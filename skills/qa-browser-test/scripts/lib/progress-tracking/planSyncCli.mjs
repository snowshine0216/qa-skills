import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { isMainModule } from '../../../../../lib/isMainModule.mjs'
import { loadDotenv, mergeConfig } from '../../../../../lib/env.mjs'
import { LIBRARY_ACCESS_HEADING } from '../test-plan/planAccess.mjs'
import { syncPlan } from './planSync.mjs'
import { syncPolicy } from './planSync/policy.mjs'
import { safeDiagnostic, reject } from './planSync/diagnostics.mjs'

function parseArguments(argv) {
  const [path, ...flags] = argv
  if (!path || path.startsWith('--')) reject('SYNC_USAGE')
  const options = { dryRun: false, adoptionPath: null, requireLibraryPool: false }
  for (let index = 0; index < flags.length; index += 1) {
    const flag = flags[index]
    if (flag === '--dry-run') options.dryRun = true
    else if (flag === '--require-library-pool') options.requireLibraryPool = true
    else if (flag === '--adopt' && flags[index + 1] && !flags[index + 1].startsWith('--')) options.adoptionPath = resolve(flags[++index])
    else reject('SYNC_USAGE')
  }
  return { runDir: resolve(path), options }
}

export async function runSyncPlanCli(argv) {
  try {
    const { runDir, options } = parseArguments(argv)
    const envInfo = JSON.parse(await readFile(join(runDir, 'context/environment.json'), 'utf8'))
    const header = await readFile(join(runDir, 'test_progress/header.md'), 'utf8')
    const literal = header.split('\n').includes(LIBRARY_ACCESS_HEADING)
    const required = literal || options.requireLibraryPool || envInfo.library_execution_policy === 'required-five-ai-admin-v1'
    const runtimeConfig = required ? mergeConfig(process.env, loadDotenv()) : undefined
    const { planAccess } = syncPolicy(envInfo, Buffer.from(header), { ...options, runtimeConfig })
    const result = await syncPlan(runDir, { ...options, planAccess, runtimeConfig })
    process.stdout.write(JSON.stringify(result) + '\n')
    return 0
  } catch (error) {
    process.stdout.write(JSON.stringify({ status: 'rejected', diagnostic_codes: [safeDiagnostic(error).code] }) + '\n')
    return error.code === 'SYNC_USAGE' ? 1 : 3
  }
}

if (isMainModule(import.meta.url)) process.exitCode = await runSyncPlanCli(process.argv.slice(2))
