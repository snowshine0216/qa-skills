import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { prepareStage7Identity } from './lib/evidence/stage7Identity.mjs'

const issue = (code, expected, actual) => ({ code, requirementId: 'R15', evidenceId: 'E7.1', expected, actual })

function parseArgv(argv) {
  const values = {}
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index]
    if (!flag?.startsWith?.('--') || values[flag] || !argv[index + 1]) return null
    values[flag] = argv[index + 1]
  }
  const allowed = new Set(['--source-identity', '--output'])
  if (!values['--source-identity'] || !values['--output']
    || Object.keys(values).some((flag) => !allowed.has(flag))) return null
  return {
    sourceIdentityPath: resolve(values['--source-identity']),
    outputPath: resolve(values['--output']),
  }
}

export function runPrepareStage7Capture({ argv = process.argv.slice(2), env = process.env } = {}) {
  const parsed = parseArgv(argv)
  if (!parsed) {
    return { valid: false, exitCode: 2, issues: [issue('INVALID_PREPARE_INVOCATION', '--source-identity --output', argv)] }
  }
  const result = prepareStage7Identity({
    ...parsed, env, assetRoot: env.CDT_RECOVERY_ASSET_ROOT,
  })
  return { ...result, exitCode: result.valid ? 0 : 3 }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const result = runPrepareStage7Capture()
  process.stdout.write(`${JSON.stringify(result)}\n`)
  process.exitCode = result.exitCode
}
