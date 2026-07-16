import { describe, it, expect } from 'vitest'
import { resolveConfluenceReadConfig } from '../read-config.mjs'

// Fake file reader — no real ~/.confluence-cli/config.json touched. Every
// test injects readFileSyncImpl so the resolver never depends on the actual
// home directory (plan Task 7: "inject the file reader so tests need no real
// home dir").
function fakeReader(pathToContent) {
  return (path) => {
    if (path in pathToContent) return pathToContent[path]
    const err = new Error(`ENOENT: no such file, open '${path}'`)
    err.code = 'ENOENT'
    throw err
  }
}

const CLI_PATH = '/fake-home/.confluence-cli/config.json'

const completeCliConfig = JSON.stringify({
  activeProfile: 'default',
  profiles: {
    default: {
      domain: 'x.atlassian.net',
      protocol: 'https',
      apiPath: '/wiki/rest/api',
      token: 'cli-token',
      authType: 'basic',
      email: 'cli@example.com',
    },
    bearer: {
      domain: 'y.atlassian.net',
      protocol: 'https',
      apiPath: '/wiki/rest/api',
      token: 'cli-bearer-token',
      authType: 'bearer',
    },
    incomplete: {
      domain: 'z.atlassian.net',
      protocol: 'https',
      // apiPath missing -> incomplete
      token: 'z-token',
      authType: 'basic',
      email: 'z@example.com',
    },
  },
})

describe('resolveConfluenceReadConfig — env origin', () => {
  it('resolves from a complete env tuple with origin "env" and default apiPath', () => {
    const config = resolveConfluenceReadConfig({
      envConfig: { CONFLUENCE_BASE_URL: 'https://env.atlassian.net', CONFLUENCE_EMAIL: 'e@example.com', CONFLUENCE_API_TOKEN: 'env-token' },
      cliConfigPath: CLI_PATH,
      readFileSyncImpl: fakeReader({}),
    })
    expect(config).toEqual({
      origin: 'env',
      baseUrl: 'https://env.atlassian.net',
      apiPath: '/wiki/rest/api',
      authType: 'basic',
      email: 'e@example.com',
      token: 'env-token',
    })
  })

  it('bearer env tuple omits email', () => {
    const config = resolveConfluenceReadConfig({
      envConfig: { CONFLUENCE_BASE_URL: 'https://env.atlassian.net', CONFLUENCE_API_TOKEN: 'env-token', CONFLUENCE_AUTH_TYPE: 'bearer' },
      cliConfigPath: CLI_PATH,
      readFileSyncImpl: fakeReader({}),
    })
    expect(config.origin).toBe('env')
    expect(config.authType).toBe('bearer')
    expect('email' in config).toBe(false)
  })

  it('env origin wins even when a complete CLI profile also exists (never mixes origins)', () => {
    const config = resolveConfluenceReadConfig({
      envConfig: { CONFLUENCE_BASE_URL: 'https://env.atlassian.net', CONFLUENCE_EMAIL: 'e@example.com', CONFLUENCE_API_TOKEN: 'env-token' },
      cliConfigPath: CLI_PATH,
      readFileSyncImpl: fakeReader({ [CLI_PATH]: completeCliConfig }),
    })
    expect(config.origin).toBe('env')
    expect(config.baseUrl).toBe('https://env.atlassian.net')
  })
})

describe('resolveConfluenceReadConfig — cli-profile origin (env incomplete)', () => {
  it('falls through to the active CLI profile when env is incomplete', () => {
    const config = resolveConfluenceReadConfig({
      envConfig: { CONFLUENCE_BASE_URL: 'https://env.atlassian.net' }, // missing email + token
      cliConfigPath: CLI_PATH,
      readFileSyncImpl: fakeReader({ [CLI_PATH]: completeCliConfig }),
    })
    expect(config).toEqual({
      origin: 'cli-profile',
      baseUrl: 'https://x.atlassian.net',
      apiPath: '/wiki/rest/api',
      authType: 'basic',
      email: 'cli@example.com',
      token: 'cli-token',
    })
  })

  it('never borrows a field from the incomplete env tuple (baseUrl comes only from the CLI profile)', () => {
    const config = resolveConfluenceReadConfig({
      envConfig: { CONFLUENCE_BASE_URL: 'https://should-not-appear.atlassian.net' },
      cliConfigPath: CLI_PATH,
      readFileSyncImpl: fakeReader({ [CLI_PATH]: completeCliConfig }),
    })
    expect(config.baseUrl).toBe('https://x.atlassian.net')
  })

  it('selects a non-active profile by explicit profileName', () => {
    const config = resolveConfluenceReadConfig({
      envConfig: {},
      cliConfigPath: CLI_PATH,
      profileName: 'bearer',
      readFileSyncImpl: fakeReader({ [CLI_PATH]: completeCliConfig }),
    })
    expect(config.origin).toBe('cli-profile')
    expect(config.baseUrl).toBe('https://y.atlassian.net')
    expect(config.authType).toBe('bearer')
    expect('email' in config).toBe(false)
  })
})

describe('resolveConfluenceReadConfig — both incomplete throws', () => {
  it('throws when env is incomplete and no confluence-cli config file exists', () => {
    expect(() => resolveConfluenceReadConfig({
      envConfig: {},
      cliConfigPath: CLI_PATH,
      readFileSyncImpl: fakeReader({}),
    })).toThrow(/No complete Confluence read-client credentials/)
  })

  it('throws when env is incomplete and the active CLI profile is itself incomplete', () => {
    const config = JSON.stringify({ activeProfile: 'incomplete', profiles: JSON.parse(completeCliConfig).profiles })
    expect(() => resolveConfluenceReadConfig({
      envConfig: {},
      cliConfigPath: CLI_PATH,
      readFileSyncImpl: fakeReader({ [CLI_PATH]: config }),
    })).toThrow(/No complete Confluence read-client credentials/)
  })

  it('throws when the CLI config file is malformed JSON', () => {
    expect(() => resolveConfluenceReadConfig({
      envConfig: {},
      cliConfigPath: CLI_PATH,
      readFileSyncImpl: fakeReader({ [CLI_PATH]: '{not json' }),
    })).toThrow(/No complete Confluence read-client credentials/)
  })
})
