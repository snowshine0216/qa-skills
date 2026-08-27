import { isAbsolute } from 'node:path'

const valueOptions = Object.freeze({
  '--locale': 'locale',
  '--config': 'configPath',
  '--output-root': 'outputRoot',
})

function environmentDefaults(env) {
  return {
    locale: env.LOCALE_TEST_LOCALE ?? null,
    configPath: env.LOCALE_TEST_CONFIG ?? null,
    outputRoot: env.LOCALE_TEST_OUTPUT_ROOT ?? null,
    help: false,
  }
}

function valueAfter(args, index, option) {
  const value = args[index + 1]
  if (!value || value.startsWith('--')) throw new Error(`${option} requires a value`)
  return value
}

function parseAt(args, index, options) {
  if (index >= args.length) return options
  const option = args[index]
  if (Object.hasOwn(valueOptions, option)) {
    const key = valueOptions[option]
    return parseAt(args, index + 2, { ...options, [key]: valueAfter(args, index, option) })
  }
  if (option === '--help' || option === '-h') {
    return parseAt(args, index + 1, { ...options, help: true })
  }
  throw new Error(`Unknown option: ${option}`)
}

function validateAbsolutePath(value, option) {
  if (value != null && !isAbsolute(value)) throw new Error(`${option} must be an absolute path`)
}

/** Pure: parse Scenario 1 CLI and environment options. */
export function parseScenario1Options(args, env = process.env) {
  const options = parseAt(args, 0, environmentDefaults(env))
  if (!options.help) {
    validateAbsolutePath(options.configPath, '--config')
    validateAbsolutePath(options.outputRoot, '--output-root')
  }
  return options
}

/** Pure: select all configured locales or exactly one requested locale. */
export function selectScenario1Locales(locales, localeCode) {
  if (!localeCode) return [...locales]
  const selected = locales.filter(locale => locale.locale === localeCode)
  if (selected.length === 0) throw new Error(`Unknown locale: ${localeCode}`)
  return selected
}
