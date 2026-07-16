import { describe, it, expect, vi, afterEach } from 'vitest'
import { buildConfluenceDeps, resolveDefaultConfluenceDeps } from '../../lib/sibling/confluenceDeps.mjs'

const CONFIG = {
  origin: 'env',
  baseUrl: 'https://x.atlassian.net',
  apiPath: '/wiki/rest/api',
  authType: 'basic',
  email: 'e@example.com',
  token: 'tok',
}

function fakeReadClient() {
  const calls = []
  const record = (name) => async (args) => {
    calls.push([name, args])
    return { name, args }
  }
  return {
    calls,
    client: {
      searchPages: record('searchPages'),
      listChildren: record('listChildren'),
      listAttachments: record('listAttachments'),
      downloadAttachment: record('downloadAttachment'),
      exportPageMarkdown: record('exportPageMarkdown'),
    },
  }
}

describe('buildConfluenceDeps', () => {
  it('returns exactly the 6 config-free fns, binding config via closure into the 4 config-taking ops', async () => {
    const { calls, client } = fakeReadClient()
    const fakeConvert = async () => ({ status: 'usable' })

    const deps = buildConfluenceDeps(CONFIG, { readClient: client, convertXMindToMarkdown: fakeConvert })

    expect(Object.keys(deps).sort()).toEqual(
      ['convertXMindToMarkdown', 'downloadAttachment', 'exportPageMarkdown', 'listAttachments', 'listChildren', 'searchPages'].sort(),
    )

    await deps.searchPages({ cql: 'type = page', start: 0, limit: 50 })
    expect(calls[0]).toEqual(['searchPages', { config: CONFIG, cql: 'type = page', start: 0, limit: 50 }])

    await deps.listChildren({ pageId: 'p1', start: 0, limit: 50 })
    expect(calls[1]).toEqual(['listChildren', { config: CONFIG, pageId: 'p1', start: 0, limit: 50 }])

    await deps.listAttachments({ pageId: 'p1' })
    expect(calls[2]).toEqual(['listAttachments', { config: CONFIG, pageId: 'p1' }])

    await deps.downloadAttachment({ pageId: 'p1', attachment: { id: 'a1' }, outputPath: '/x', maxBytes: 10 })
    expect(calls[3]).toEqual(['downloadAttachment', { config: CONFIG, pageId: 'p1', attachment: { id: 'a1' }, outputPath: '/x', maxBytes: 10 }])
  })

  it('exportPageMarkdown is bound WITHOUT config (the CLI export path takes none)', async () => {
    const { calls, client } = fakeReadClient()
    const deps = buildConfluenceDeps(CONFIG, { readClient: client })

    await deps.exportPageMarkdown({ pageId: 'p1', outputPath: '/x' })
    expect(calls[0]).toEqual(['exportPageMarkdown', { pageId: 'p1', outputPath: '/x' }])
  })

  it('convertXMindToMarkdown is passed straight through, unwrapped', () => {
    const fakeConvert = async () => ({ status: 'usable' })
    const { client } = fakeReadClient()
    const deps = buildConfluenceDeps(CONFIG, { readClient: client, convertXMindToMarkdown: fakeConvert })
    expect(deps.convertXMindToMarkdown).toBe(fakeConvert)
  })

  it('defaults to the real lib/confluence/read-client.mjs + real convertXMindToMarkdown when no overrides are given', () => {
    const deps = buildConfluenceDeps(CONFIG)
    expect(typeof deps.searchPages).toBe('function')
    expect(typeof deps.convertXMindToMarkdown).toBe('function')
  })
})

describe('resolveDefaultConfluenceDeps', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns null with a typed console warning (never throws) when no complete credential tuple exists', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const result = resolveDefaultConfluenceDeps(
      {},
      {
        cliConfigPath: '/fake-home/.confluence-cli/config.json',
        readFileSyncImpl: () => {
          const err = new Error('ENOENT: no such file')
          err.code = 'ENOENT'
          throw err
        },
        loadDotenvImpl: () => ({}),
      },
    )

    expect(result).toBeNull()
    expect(warnSpy).toHaveBeenCalledTimes(1)
    expect(warnSpy.mock.calls[0][0]).toMatch(/confluence/i)
  })

  it('resolves bound deps from a complete env tuple, injecting the fake read client', () => {
    const { client } = fakeReadClient()
    const env = {
      CONFLUENCE_BASE_URL: 'https://x.atlassian.net',
      CONFLUENCE_EMAIL: 'e@example.com',
      CONFLUENCE_API_TOKEN: 'tok',
    }

    const deps = resolveDefaultConfluenceDeps(env, {
      cliConfigPath: '/fake-home/.confluence-cli/config.json',
      readFileSyncImpl: () => {
        const err = new Error('ENOENT: no such file')
        err.code = 'ENOENT'
        throw err
      },
      loadDotenvImpl: () => ({}),
      readClient: client,
    })

    expect(deps).not.toBeNull()
    expect(Object.keys(deps).sort()).toEqual(
      ['convertXMindToMarkdown', 'downloadAttachment', 'exportPageMarkdown', 'listAttachments', 'listChildren', 'searchPages'].sort(),
    )
  })

  it('falls through to a complete CLI profile when the env tuple is incomplete', () => {
    const { client } = fakeReadClient()
    const cliConfigPath = '/fake-home/.confluence-cli/config.json'
    const cliConfig = JSON.stringify({
      activeProfile: 'default',
      profiles: {
        default: {
          domain: 'cli.atlassian.net',
          protocol: 'https',
          apiPath: '/wiki/rest/api',
          token: 'cli-token',
          authType: 'basic',
          email: 'cli@example.com',
        },
      },
    })

    const deps = resolveDefaultConfluenceDeps(
      {},
      {
        cliConfigPath,
        readFileSyncImpl: (path) => {
          if (path === cliConfigPath) return cliConfig
          const err = new Error('ENOENT')
          err.code = 'ENOENT'
          throw err
        },
        loadDotenvImpl: () => ({}),
        readClient: client,
      },
    )

    expect(deps).not.toBeNull()
    expect(typeof deps.searchPages).toBe('function')
  })
})
