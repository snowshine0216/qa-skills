const valueOptions = new Map([
  ['--locale', 'locale'],
  ['--config', 'configPath'],
  ['--output-root', 'outputRoot'],
])

const overrideOptions = new Map([
  ['--user', 'user'],
  ['--pass', 'pass'],
  ['--url', 'url'],
])

function parseBoolean(value, name) {
  if (value == null || value === '') return false
  if (['1', 'true', 'yes', 'on'].includes(value.toLowerCase())) return true
  if (['0', 'false', 'no', 'off'].includes(value.toLowerCase())) return false
  throw new Error(`${name} must be true or false`)
}

function environmentDefaults(env) {
  const configuredHeadless = env.LOCALE_TEST_HEADLESS
  return {
    locale: env.LOCALE_TEST_LOCALE ?? null,
    configPath: env.LOCALE_TEST_CONFIG ?? null,
    outputRoot: env.LOCALE_TEST_OUTPUT_ROOT ?? null,
    headless: configuredHeadless == null || configuredHeadless === ''
      ? true
      : parseBoolean(configuredHeadless, 'LOCALE_TEST_HEADLESS'),
    user: env.LOCALE_TEST_USER ?? null,
    pass: env.LOCALE_TEST_PASS ?? null,
    url: env.LOCALE_TEST_URL ?? null,
    help: false,
  }
}

function valueAfter(args, index, option) {
  const value = args[index + 1]
  if (!value || value.startsWith('--')) throw new Error(`${option} requires a value`)
  return value
}

/** Pure: parse Scenario 2 CLI and environment options. */
export function parseScenario2Options(args, env = process.env) {
  const options = environmentDefaults(env)
  for (let index = 0; index < args.length; index += 1) {
    const option = args[index]
    if (valueOptions.has(option) || overrideOptions.has(option)) {
      const key = valueOptions.get(option) ?? overrideOptions.get(option)
      options[key] = valueAfter(args, index, option)
      index += 1
    } else if (option === '--headed') options.headless = false
    else if (option === '--headless') options.headless = true
    else if (option === '--help' || option === '-h') options.help = true
    else throw new Error(`Unknown option: ${option}`)
  }
  return options
}

/** Pure: select all configured locales or exactly one requested locale. */
export function selectScenario2Locales(locales, localeCode) {
  if (!localeCode) return [...locales]
  const selected = locales.filter(locale => locale.locale === localeCode)
  if (selected.length === 0) throw new Error(`Unknown locale: ${localeCode}`)
  return selected
}

/** Pure: apply credential/environment overrides without mutating config. */
export function applyScenario2LocaleOverrides(locales, options) {
  const overrides = Object.fromEntries(
    ['user', 'pass', 'url']
      .filter(key => options[key] != null)
      .map(key => [key, options[key]]),
  )
  if (Object.keys(overrides).length === 0) return locales.map(locale => ({ ...locale }))
  if (locales.length !== 1) throw new Error('User, password, and URL overrides require a single locale')
  return [{ ...locales[0], ...overrides }]
}
