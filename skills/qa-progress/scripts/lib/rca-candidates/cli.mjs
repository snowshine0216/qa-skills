import { acquireCandidates } from './acquire.mjs'
import { readJson } from './storage.mjs'
const flags = { '--input': 'input', '--main-root': 'mainRoot', '--fixture-root': 'fixtureRoot', '--source-package': 'sourcePackagePath' }
function optionsOf(argv) {
  const options = {}
  for (let index = 0; index < argv.length; index += 2) {
    const key = flags[argv[index]], value = argv[index + 1]
    if (!key || !value || value.startsWith('--') || options[key]) throw new Error('INVALID_OPTIONS')
    options[key] = value
  }
  if (!options.input || (options.fixtureRoot && options.mainRoot)) throw new Error('INVALID_OPTIONS')
  return options
}
export async function runCandidateCli(argv) {
  try {
    const options = optionsOf(argv)
    const input = readJson(options.input)
    const sourcePackage = options.sourcePackagePath ? readJson(options.sourcePackagePath) : undefined
    return await acquireCandidates(input, { ...options, sourcePackage })
  } catch (error) {
    const code = /^[A-Z][A-Z_]+$/.test(error?.message ?? '') ? error.message : 'CAPTURE_FAILED'
    return { schema: 'qa-progress-rca-result/v1', exitCode: 1, error: code }
  }
}
