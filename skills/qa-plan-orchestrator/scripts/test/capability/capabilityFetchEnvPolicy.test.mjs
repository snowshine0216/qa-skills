// Batch 2B split of ensureCapabilityEvidence.mjs: the fetch-enable policy /
// env parsing now lives in capabilityFetchEnvPolicy.mjs. Focused pin of its
// direct import surface — default-on, fail-safe opt-out, unrecognized values
// throw. The full duplicated-branch-agreement suite (both resolvers pinned
// branch-for-branch against every disabling/enabling/unrecognized value)
// stays in ensureCapabilityEvidence.test.mjs, unchanged, importing through
// the facade.
import { describe, it, expect, beforeEach, vi } from 'vitest'

// Credential resolution is a REAL disk read of ~/.confluence-cli/config.json
// on any developer machine that has the confluence CLI configured. Spying on
// it here (the true system boundary) is what lets the suite assert the
// negative — must be declared before the module under test is imported.
vi.mock('../../../../../lib/confluence/read-config.mjs', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, resolveConfluenceReadConfig: vi.fn(actual.resolveConfluenceReadConfig) }
})
import { resolveConfluenceReadConfig } from '../../../../../lib/confluence/read-config.mjs'
import { resolveCapabilityFetchExecFile, resolveCapabilityFetchConfluenceConfig } from '../../lib/capability/capabilityFetchEnvPolicy.mjs'

describe('resolveCapabilityFetchExecFile — direct import from the new leaf', () => {
  it('resolves to a real spawnSync-shaped function when unset (default-on)', () => {
    expect(typeof resolveCapabilityFetchExecFile({})).toBe('function')
  })

  it.each(['0', 'false', 'no', 'off', 'n', '', '  0  '])('is undefined for the disabling value %j', (value) => {
    expect(resolveCapabilityFetchExecFile({ FQPO_ENABLE_CAPABILITY_FETCH: value })).toBeUndefined()
  })

  it.each(['1', 'true', 'yes', 'on', 'y'])('resolves to a real function for the enabling value %j', (value) => {
    expect(typeof resolveCapabilityFetchExecFile({ FQPO_ENABLE_CAPABILITY_FETCH: value })).toBe('function')
  })

  it('THROWS naming the variable and accepted values for an unrecognized value', () => {
    expect(() => resolveCapabilityFetchExecFile({ FQPO_ENABLE_CAPABILITY_FETCH: 'flase' })).toThrow(/FQPO_ENABLE_CAPABILITY_FETCH/)
  })
})

describe('resolveCapabilityFetchConfluenceConfig — direct import from the new leaf', () => {
  beforeEach(() => { vi.mocked(resolveConfluenceReadConfig).mockClear() })

  it('consults the read-config resolver when unset (default-on)', () => {
    const config = resolveCapabilityFetchConfluenceConfig({
      CONFLUENCE_BASE_URL: 'https://example.atlassian.net', CONFLUENCE_EMAIL: 'qa@example.com', CONFLUENCE_API_TOKEN: 'token',
    })
    expect(resolveConfluenceReadConfig).toHaveBeenCalledTimes(1)
    expect(config).toMatchObject({ baseUrl: 'https://example.atlassian.net' })
  })

  it('returns null WITHOUT reading credentials for a disabling value', () => {
    expect(resolveCapabilityFetchConfluenceConfig({ FQPO_ENABLE_CAPABILITY_FETCH: '0' })).toBeNull()
    expect(resolveConfluenceReadConfig).not.toHaveBeenCalled()
  })

  it('THROWS WITHOUT reading credentials for an unrecognized value', () => {
    expect(() => resolveCapabilityFetchConfluenceConfig({ FQPO_ENABLE_CAPABILITY_FETCH: 'garbage' })).toThrow(/FQPO_ENABLE_CAPABILITY_FETCH/)
    expect(resolveConfluenceReadConfig).not.toHaveBeenCalled()
  })

  it('degrades to null (never throws) when enabled but no credentials exist', () => {
    vi.mocked(resolveConfluenceReadConfig).mockImplementationOnce(() => { throw new Error('no complete tuple') })
    expect(resolveCapabilityFetchConfluenceConfig({})).toBeNull()
  })
})
