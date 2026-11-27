import { describe, expect, it } from 'vitest'

import { prepareClaudeSubscriptionStart } from '../proxy-policy.mjs'

const matchingProvider = (proxy, accountProxies = {}) => [
  { id: 'claude', proxy, accountProxies },
]

describe('Claude subscription startup policy', () => {
  it('sets Code Mode after an exact provider proxy match', () => {
    const processEnv = {
      HTTPS_PROXY: 'https://proxy.example.test:8443',
      KEEP_ME: 'unchanged',
      CLAUDE_CODE_EXPERIMENTAL_CODE_MODE: '0',
    }

    const result = prepareClaudeSubscriptionStart({
      processEnv,
      claudeSettingsEnv: {},
      magpieProviders: matchingProvider('https://proxy.example.test:8443/'),
    })

    expect(result).toEqual({
      ...processEnv,
      CLAUDE_CODE_EXPERIMENTAL_CODE_MODE: '1',
    })
    expect(processEnv.CLAUDE_CODE_EXPERIMENTAL_CODE_MODE).toBe('0')
  })

  it('applies a Claude settings override for the same environment key', () => {
    const result = prepareClaudeSubscriptionStart({
      processEnv: { HTTPS_PROXY: 'https://old-proxy.example.test' },
      claudeSettingsEnv: { HTTPS_PROXY: 'https://settings-proxy.example.test' },
      magpieProviders: matchingProvider('https://settings-proxy.example.test'),
    })

    expect(result.HTTPS_PROXY).toBe('https://old-proxy.example.test')
    expect(result.CLAUDE_CODE_EXPERIMENTAL_CODE_MODE).toBe('1')
  })

  it('uses Claude published lower-case proxy priority', () => {
    const result = prepareClaudeSubscriptionStart({
      processEnv: {
        https_proxy: 'http://lower.example.test:8080',
        HTTPS_PROXY: 'http://upper.example.test:8080',
        http_proxy: 'http://plain-lower.example.test:8080',
        HTTP_PROXY: 'http://plain-upper.example.test:8080',
      },
      claudeSettingsEnv: {},
      magpieProviders: matchingProvider('http://lower.example.test:8080'),
    })

    expect(result.CLAUDE_CODE_EXPERIMENTAL_CODE_MODE).toBe('1')
  })

  it('uses the approved account override before the provider proxy', () => {
    const magpieProviders = matchingProvider('http://provider.example.test:8080', {
      'work@example.test': 'http://account.example.test:8080/',
      'sibling@example.test': 'http://sibling.example.test:8080',
    })
    const original = structuredClone(magpieProviders)

    const result = prepareClaudeSubscriptionStart({
      processEnv: {
        HTTPS_PROXY: 'http://account.example.test:8080',
        SIBLING_SETTING: 'preserved',
      },
      claudeSettingsEnv: {},
      magpieProviders,
      claudeAccount: ' Work@Example.Test ',
    })

    expect(result.SIBLING_SETTING).toBe('preserved')
    expect(magpieProviders).toEqual(original)
  })

  it('requires credentials in proxy URLs to match', () => {
    expect(() =>
      prepareClaudeSubscriptionStart({
        processEnv: { HTTPS_PROXY: 'http://user:secret@proxy.example.test:8080' },
        claudeSettingsEnv: {},
        magpieProviders: matchingProvider('http://user:different@proxy.example.test:8080'),
      }),
    ).toThrow('Claude subscription proxy preflight failed')
  })

  it.each([
    {
      processEnv: { HTTPS_PROXY: 'http://direct.example.test:8080' },
      magpieProviders: matchingProvider('http://drift.example.test:8080'),
    },
    {
      processEnv: { HTTPS_PROXY: 'http://direct.example.test:8080' },
      magpieProviders: [{ id: 'claude' }],
    },
    {
      processEnv: {},
      magpieProviders: matchingProvider('http://provider.example.test:8080'),
    },
  ])('rejects missing or mismatched explicit proxy without disclosing values', (input) => {
    let error
    try {
      prepareClaudeSubscriptionStart({ ...input, claudeSettingsEnv: {} })
    } catch (caught) {
      error = caught
    }

    expect(error?.message).toBe('Claude subscription proxy preflight failed')
    expect(error?.message).not.toContain('example.test')
  })
})
