import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { prepareStage5Identity } from './lib/evidence/stage5Identity.mjs'

const issue = (code, expected, actual) => ({ code, requirementId: 'R15', evidenceId: 'E5.1', expected, actual })

export function parsePrepareStage5Argv(argv) {
  const values = {}
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index]
    if (!flag?.startsWith?.('--') || values[flag] || !argv[index + 1]) return null
    values[flag] = argv[index + 1]
  }
  if (!values['--source-manifest'] || !values['--fulfillment'] || !values['--output']) return null
  return {
    sourceManifestPath: resolve(values['--source-manifest']),
    fulfillmentPath: resolve(values['--fulfillment']),
    outputPath: resolve(values['--output']),
  }
}

export function runPrepareStage5CaptureCli({ argv = process.argv.slice(2), env = process.env } = {}) {
  const parsed = parsePrepareStage5Argv(argv)
  if (!parsed) {
    return { valid: false, exitCode: 2, issues: [issue('INVALID_PREPARE_INVOCATION', '--source-manifest --fulfillment --output', argv)] }
  }
  const result = prepareStage5Identity({ ...parsed, env, assetRoot: env.CDT_RECOVERY_ASSET_ROOT })
  return { ...result, exitCode: result.valid ? 0 : 3 }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const result = runPrepareStage5CaptureCli()
  process.stdout.write(`${JSON.stringify({ valid: result.valid, exitCode: result.exitCode, issues: result.issues ?? [] })}\n`)
  process.exitCode = result.exitCode
}
