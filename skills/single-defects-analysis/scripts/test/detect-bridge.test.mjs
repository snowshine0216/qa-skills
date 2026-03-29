import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'

// Hoist spawnSync mock so vi.mock factory can reference it
const { spawnSync } = vi.hoisted(() => {
  const spawnSync = vi.fn()
  return { spawnSync }
})

vi.mock('node:child_process', () => ({
  spawnSync,
}))

const { detectBridge } = await import('../lib/spawn-stub.mjs')

// Helper: make spawnSync return ENOENT for a given binary, success for others
function mockCmdExists(availableBins) {
  spawnSync.mockImplementation((bin) => {
    if (availableBins.includes(bin)) return {}
    return { error: { code: 'ENOENT' } }
  })
}

describe('detectBridge', () => {
  const ENV_KEYS = ['ANTHROPIC_API_KEY', 'LLM_API_KEY', 'GITHUB_TOKEN']

  beforeEach(() => {
    ENV_KEYS.forEach((k) => delete process.env[k])
  })

  afterEach(() => {
    vi.resetAllMocks()
    ENV_KEYS.forEach((k) => delete process.env[k])
  })

  it('returns "claude" when claude CLI is available', () => {
    mockCmdExists(['claude'])
    expect(detectBridge()).toBe('claude')
  })

  it('returns "codex" when codex CLI is available and claude is not', () => {
    mockCmdExists(['codex'])
    expect(detectBridge()).toBe('codex')
  })

  it('returns "api" when ANTHROPIC_API_KEY is set and no CLIs available', () => {
    mockCmdExists([])
    process.env.ANTHROPIC_API_KEY = 'sk-ant-test'
    expect(detectBridge()).toBe('api')
  })

  it('returns "api" when LLM_API_KEY is set and no CLIs available', () => {
    mockCmdExists([])
    process.env.LLM_API_KEY = 'custom-key'
    expect(detectBridge()).toBe('api')
  })

  it('returns "copilot" when GITHUB_TOKEN is set and no CLIs or API keys available', () => {
    mockCmdExists([])
    process.env.GITHUB_TOKEN = 'ghp_test'
    expect(detectBridge()).toBe('copilot')
  })

  it('returns "stub" when nothing is available', () => {
    mockCmdExists([])
    expect(detectBridge()).toBe('stub')
  })

  it('falls back to claude before codex when no API key or GITHUB_TOKEN', () => {
    mockCmdExists(['claude', 'codex'])
    expect(detectBridge()).toBe('claude')
  })

  it('prefers copilot over claude CLI when GITHUB_TOKEN is set', () => {
    mockCmdExists(['claude'])
    process.env.GITHUB_TOKEN = 'ghp_test'
    expect(detectBridge()).toBe('copilot')
  })

  it('prefers copilot over api when both GITHUB_TOKEN and ANTHROPIC_API_KEY are set', () => {
    mockCmdExists([])
    process.env.GITHUB_TOKEN = 'ghp_test'
    process.env.ANTHROPIC_API_KEY = 'sk-ant-test'
    expect(detectBridge()).toBe('copilot')
  })

  it('prefers api over claude CLI when ANTHROPIC_API_KEY is set and no GITHUB_TOKEN', () => {
    mockCmdExists(['claude'])
    process.env.ANTHROPIC_API_KEY = 'sk-ant-test'
    expect(detectBridge()).toBe('api')
  })
})
