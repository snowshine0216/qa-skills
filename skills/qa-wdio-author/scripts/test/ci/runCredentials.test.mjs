import { describe, it, expect } from 'vitest'
import { readsRunCredentials } from '../../lib/ci/runCredentials.mjs'

describe('readsRunCredentials', () => {
  it.each([
    ['browsers.params.credentials', 'const credentials = () => browsers.params.credentials;'],
    ['browsers.params.credentials.username', 'await login(browsers.params.credentials.username, "");'],
    ['optional chaining', 'const creds = browsers?.params?.credentials ?? {};'],
    ['browser.options.params', 'const user = browser.options.params.credentials.username;'],
    ['browser.options optional', 'const user = browser.options.params?.credentials;'],
    ['browser.params', 'login(browser.params.credentials);'],
    ['spread', 'const c = { ...browsers.params.credentials };'],
    ['bracket access', "const c = browsers.params['credentials'];"],
    ['destructured from params', 'const { credentials } = browsers.params;'],
    ['destructured from browser.options.params', 'const { credentials: creds } = browser.options.params;'],
    ['customCredentials helper', "const specConfiguration = { ...customCredentials('_prompt') };"],
  ])('detects %s', (_label, source) => {
    expect(readsRunCredentials(source)).toBe(true)
  })

  it.each([
    ['pinned constants module', [
      "import { advancedPdfSettingsPrimaryUser } from '../../../../constants/reportAdvancedPdfSettingsUsers.js';",
      'const credentials = () => advancedPdfSettingsPrimaryUser;',
    ].join('\n')],
    ['web server basic auth only', 'login(browsers.params.credentials.webServerUsername, browsers.params.credentials.webServerPassword);'],
    ['line comment run command', '// npm run wdio -- --params.credentials.username=ari --params.credentials.password=abc'],
    ['block comment', '/* reads browsers.params.credentials instead of a pinned user */\nconst c = pinned;'],
    ['other credentials objects', 'const { credentials } = specConfiguration; login(consts.mstrUser.credentials);'],
    ['empty source', ''],
  ])('ignores %s', (_label, source) => {
    expect(readsRunCredentials(source)).toBe(false)
  })

  it('treats non-string input as not readable source (false)', () => {
    expect(readsRunCredentials(undefined)).toBe(false)
  })

  it('keeps URLs in strings from swallowing a credentials read on the same line', () => {
    const source = "const url = 'https://host/lib'; const c = browsers.params.credentials;"
    expect(readsRunCredentials(source)).toBe(true)
  })
})
