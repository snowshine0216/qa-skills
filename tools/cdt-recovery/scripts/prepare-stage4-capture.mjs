import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { prepareStage4CaptureIdentity } from './lib/evidence/stage4Identity.mjs'

const issue = (code, expected, actual) => ({ code, requirementId: 'R15', evidenceId: 'E4.1', expected, actual })

export function parsePrepareStage4Argv(argv) {
  const values = {}
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index]
    if (!flag?.startsWith?.('--') || values[flag] || !argv[index + 1]) return null
    values[flag] = argv[index + 1]
  }
  if (!values['--source-manifest'] || !values['--publication-receipt'] || !values['--output']) return null
  return {
    sourceManifestPath: resolve(values['--source-manifest']),
    publicationReceiptPath: resolve(values['--publication-receipt']),
    outputPath: resolve(values['--output']),
  }
}

export function runPrepareStage4CaptureCli({ argv = process.argv.slice(2), env = process.env } = {}) {
  const parsed = parsePrepareStage4Argv(argv)
  if (!parsed) {
    return { valid: false, exitCode: 2, issues: [issue('INVALID_PREPARE_INVOCATION', '--source-manifest --publication-receipt --output', argv)] }
  }
  const result = prepareStage4CaptureIdentity({
    ...parsed, env,
    assetRoot: env.CDT_RECOVERY_ASSET_ROOT,
    readHead: env.CDT_RECOVERY_HEAD_SHA ? () => env.CDT_RECOVERY_HEAD_SHA : undefined,
  })
  return { ...result, exitCode: result.valid ? 0 : 3 }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const result = runPrepareStage4CaptureCli()
  process.stdout.write(`${JSON.stringify({ valid: result.valid, exitCode: result.exitCode, issues: result.issues ?? [] })}\n`)
  process.exitCode = result.exitCode
}
