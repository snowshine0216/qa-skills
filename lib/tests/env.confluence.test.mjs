import { describe, it, expect } from 'vitest'
import { getConfluenceConfig } from '../env.mjs'

// Pure config resolution — every case passes a plain config object, never
// touches real process.env or a real .env file (repo convention, see
// env.test.mjs for getJiraConfig/getJenkinsConfig).
describe('getConfluenceConfig', () => {
  it('throws when CONFLUENCE_BASE_URL is missing', () => {
    expect(() => getConfluenceConfig({ CONFLUENCE_API_TOKEN: 'tok', CONFLUENCE_EMAIL: 'u@example.com' }))
      .toThrow('CONFLUENCE_BASE_URL')
  })

  it('throws when CONFLUENCE_API_TOKEN is missing', () => {
    expect(() => getConfluenceConfig({ CONFLUENCE_BASE_URL: 'https://x.atlassian.net', CONFLUENCE_EMAIL: 'u@example.com' }))
      .toThrow('CONFLUENCE_API_TOKEN')
  })

  it('defaults authType to basic and throws when email is missing (neither CONFLUENCE_EMAIL nor CONFLUENCE_API_EMAIL)', () => {
    expect(() => getConfluenceConfig({ CONFLUENCE_BASE_URL: 'https://x.atlassian.net', CONFLUENCE_API_TOKEN: 'tok' }))
      .toThrow('CONFLUENCE_EMAIL')
  })

  it('returns basic-auth shape when CONFLUENCE_EMAIL is present', () => {
    expect(getConfluenceConfig({
      CONFLUENCE_BASE_URL: 'https://x.atlassian.net',
      CONFLUENCE_API_TOKEN: 'tok',
      CONFLUENCE_EMAIL: 'u@example.com',
    })).toEqual({
      baseUrl: 'https://x.atlassian.net',
      authType: 'basic',
      email: 'u@example.com',
      token: 'tok',
    })
  })

  it('falls back to CONFLUENCE_API_EMAIL when CONFLUENCE_EMAIL is absent', () => {
    expect(getConfluenceConfig({
      CONFLUENCE_BASE_URL: 'https://x.atlassian.net',
      CONFLUENCE_API_TOKEN: 'tok',
      CONFLUENCE_API_EMAIL: 'fallback@example.com',
    })).toEqual({
      baseUrl: 'https://x.atlassian.net',
      authType: 'basic',
      email: 'fallback@example.com',
      token: 'tok',
    })
  })

  it('prefers CONFLUENCE_EMAIL over CONFLUENCE_API_EMAIL when both are set', () => {
    const config = getConfluenceConfig({
      CONFLUENCE_BASE_URL: 'https://x.atlassian.net',
      CONFLUENCE_API_TOKEN: 'tok',
      CONFLUENCE_EMAIL: 'preferred@example.com',
      CONFLUENCE_API_EMAIL: 'fallback@example.com',
    })
    expect(config.email).toBe('preferred@example.com')
  })

  it('bearer authType omits email entirely and does not require it', () => {
    const config = getConfluenceConfig({
      CONFLUENCE_BASE_URL: 'https://x.atlassian.net',
      CONFLUENCE_API_TOKEN: 'tok',
      CONFLUENCE_AUTH_TYPE: 'bearer',
    })
    expect(config).toEqual({
      baseUrl: 'https://x.atlassian.net',
      authType: 'bearer',
      token: 'tok',
    })
    expect('email' in config).toBe(false)
  })

  it('bearer authType ignores a stray CONFLUENCE_EMAIL value', () => {
    const config = getConfluenceConfig({
      CONFLUENCE_BASE_URL: 'https://x.atlassian.net',
      CONFLUENCE_API_TOKEN: 'tok',
      CONFLUENCE_AUTH_TYPE: 'bearer',
      CONFLUENCE_EMAIL: 'ignored@example.com',
    })
    expect('email' in config).toBe(false)
  })
})
