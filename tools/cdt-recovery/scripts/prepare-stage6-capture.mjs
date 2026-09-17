import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { prepareStage6Identity } from './lib/evidence/stage6Identity.mjs'

function parseArgv(argv) {
  const values = {}
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index]
    const value = argv[index + 1]
    if (!['--fulfillment', '--proof-search', '--output'].includes(flag) || !value || values[flag]) return null
    values[flag] = value
  }
  return Object.keys(values).length === 3 ? {
    fulfillmentPath: resolve(values['--fulfillment']),
    proofSearchPath: resolve(values['--proof-search']),
    outputPath: resolve(values['--output']),
  } : null
}

export function runPrepareStage6Capture({ argv = process.argv.slice(2) } = {}) {
  const parsed = parseArgv(argv)
  if (!parsed) return { valid: false, exitCode: 2, issues: [{ code: 'INVALID_CAPTURE_IDENTITY_INVOCATION' }] }
  mkdirSync(dirname(parsed.outputPath), { recursive: true })
  const result = prepareStage6Identity(parsed)
  return { ...result, exitCode: result.valid ? 0 : 3 }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const result = runPrepareStage6Capture()
  process.stdout.write(`${JSON.stringify(result)}\n`)
  process.exitCode = result.exitCode
}
