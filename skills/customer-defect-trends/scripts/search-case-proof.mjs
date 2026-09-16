import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runCaseProofSearch } from './lib/runtime/caseProofSearch.mjs'
import { parseCaseProofSearchArgv } from './lib/runtime/caseProofSearchConfig.mjs'

export async function runCaseProofSearchCli({ argv = process.argv.slice(2), readManifest = readFileSync } = {}) {
  const parsed = parseCaseProofSearchArgv(argv)
  if (!parsed) return { exitCode: 2, issues: [{ code: 'INVALID_PROOF_SEARCH_INVOCATION' }] }
  try {
    const manifest = JSON.parse(readManifest(parsed.manifestPath, 'utf8'))
    return runCaseProofSearch({
      manifest,
      outputRoot: parsed.outputRoot,
      dryRun: parsed.dryRun,
    })
  } catch (error) {
    return {
      exitCode: 2,
      issues: [{ code: 'INVALID_PROOF_SEARCH_MANIFEST', actual: error?.message ?? String(error) }],
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const result = await runCaseProofSearchCli()
  process.stdout.write(`${JSON.stringify(result)}\n`)
  process.exitCode = result.exitCode
}
