import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mergeConfig, requireConfig, getTeamsConfig, getFeishuConfig, getJiraConfig } from './env.mjs'

describe('mergeConfig', () => {
  it('env vars take precedence over dotenv', () => {
    const result = mergeConfig(
      { FEISHU_APP_ID: 'env-id' },
      { FEISHU_APP_ID: 'dotenv-id', FEISHU_APP_SECRET: 'dotenv-secret' }
    )
    expect(result.FEISHU_APP_ID).toBe('env-id')
    expect(result.FEISHU_APP_SECRET).toBe('dotenv-secret')
  })

  it('treats empty string as absent', () => {
    const result = mergeConfig(
      { FEISHU_APP_ID: '' },
      { FEISHU_APP_ID: 'dotenv-id' }
    )
    // empty env var should not shadow the dotenv value
    expect(result.FEISHU_APP_ID).toBe('dotenv-id')
  })

  it('treats undefined as absent', () => {
    const result = mergeConfig(
      { FEISHU_APP_ID: undefined },
      { FEISHU_APP_ID: 'dotenv-id' }
    )
    expect(result.FEISHU_APP_ID).toBe('dotenv-id')
  })

  it('treats null as absent', () => {
    const result = mergeConfig(
      { FEISHU_APP_ID: null },
      { FEISHU_APP_ID: 'dotenv-id' }
    )
    expect(result.FEISHU_APP_ID).toBe('dotenv-id')
  })

  it('is deterministic — same input produces same output', () => {
    const a = mergeConfig({ FOO: 'a' }, { BAR: 'b' })
    const b = mergeConfig({ FOO: 'a' }, { BAR: 'b' })
    expect(a).toEqual(b)
  })
})

describe('requireConfig', () => {
  it('returns value when key is present', () => {
    expect(requireConfig({ MY_KEY: 'hello' }, 'MY_KEY')).toBe('hello')
  })

  it('throws when key is missing', () => {
    expect(() => requireConfig({}, 'TEAMS_WEBHOOK_URL')).toThrow('TEAMS_WEBHOOK_URL')
  })

  it('throws when value is empty string', () => {
    expect(() => requireConfig({ TEAMS_WEBHOOK_URL: '' }, 'TEAMS_WEBHOOK_URL')).toThrow('TEAMS_WEBHOOK_URL')
  })

  it('throws when value is undefined', () => {
    expect(() => requireConfig({ TEAMS_WEBHOOK_URL: undefined }, 'TEAMS_WEBHOOK_URL')).toThrow('TEAMS_WEBHOOK_URL')
  })

  it('error message includes setup hint', () => {
    try {
      requireConfig({}, 'TEAMS_WEBHOOK_URL')
    } catch (e) {
      expect(e.message).toMatch(/\.env/)
    }
  })
})

describe('getTeamsConfig', () => {
  beforeEach(() => {
    process.env.TEAMS_WEBHOOK_URL = 'https://test.webhook.office.com/xxx'
  })

  afterEach(() => {
    delete process.env.TEAMS_WEBHOOK_URL
  })

  it('returns webhookUrl from env', () => {
    const config = getTeamsConfig()
    expect(config.webhookUrl).toBe('https://test.webhook.office.com/xxx')
  })

  it('returns default timeout and maxRetries', () => {
    const config = getTeamsConfig()
    expect(config.timeout).toBeGreaterThan(0)
    expect(config.maxRetries).toBeGreaterThan(0)
  })

  it('throws when TEAMS_WEBHOOK_URL is missing', () => {
    delete process.env.TEAMS_WEBHOOK_URL
    expect(() => getTeamsConfig()).toThrow('TEAMS_WEBHOOK_URL')
  })
})

describe('getFeishuConfig', () => {
  beforeEach(() => {
    process.env.FEISHU_APP_ID = 'cli_test'
    process.env.FEISHU_APP_SECRET = 'secret_test'
    process.env.FEISHU_CHAT_ID = 'oc_test'
  })

  afterEach(() => {
    delete process.env.FEISHU_APP_ID
    delete process.env.FEISHU_APP_SECRET
    delete process.env.FEISHU_CHAT_ID
  })

  it('returns feishu credentials from env', () => {
    const config = getFeishuConfig()
    expect(config.appId).toBe('cli_test')
    expect(config.appSecret).toBe('secret_test')
    expect(config.defaultChatId).toBe('oc_test')
  })

  it('throws when FEISHU_APP_ID is missing', () => {
    delete process.env.FEISHU_APP_ID
    expect(() => getFeishuConfig()).toThrow('FEISHU_APP_ID')
  })
})

describe('getJiraConfig', () => {
  beforeEach(() => {
    delete process.env.JIRA_BASE_URL
    delete process.env.JIRA_API_TOKEN
    delete process.env.JIRA_USER_EMAIL
  })

  afterEach(() => {
    delete process.env.JIRA_BASE_URL
    delete process.env.JIRA_API_TOKEN
    delete process.env.JIRA_USER_EMAIL
  })

  it('throws when JIRA_BASE_URL is missing', () => {
    process.env.JIRA_API_TOKEN = 'tok'
    process.env.JIRA_USER_EMAIL = 'u@x.com'
    expect(() => getJiraConfig()).toThrow('JIRA_BASE_URL')
  })

  it('throws when JIRA_API_TOKEN is missing', () => {
    process.env.JIRA_BASE_URL = 'https://jira.example.com'
    process.env.JIRA_USER_EMAIL = 'u@x.com'
    expect(() => getJiraConfig()).toThrow('JIRA_API_TOKEN')
  })

  it('throws when JIRA_USER_EMAIL is missing', () => {
    process.env.JIRA_BASE_URL = 'https://jira.example.com'
    process.env.JIRA_API_TOKEN = 'tok'
    expect(() => getJiraConfig()).toThrow('JIRA_USER_EMAIL')
  })

  it('returns correct shape when all vars present', () => {
    process.env.JIRA_BASE_URL = 'https://jira.example.com'
    process.env.JIRA_API_TOKEN = 'tok'
    process.env.JIRA_USER_EMAIL = 'u@x.com'
    expect(getJiraConfig()).toEqual({
      baseUrl: 'https://jira.example.com',
      token: 'tok',
      userEmail: 'u@x.com',
    })
  })
})
