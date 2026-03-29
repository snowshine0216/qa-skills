import { describe, it, expect } from 'vitest'
import { detectBridge } from './spawn-bridge.mjs'

describe('detectBridge — priority order', () => {
  it('prefers copilot when GITHUB_TOKEN is set', () => {
    expect(detectBridge({ GITHUB_TOKEN: 'tok' }, () => false)).toBe('copilot')
  })

  it('prefers copilot over api when both are set', () => {
    expect(detectBridge({ GITHUB_TOKEN: 'tok', ANTHROPIC_API_KEY: 'key' }, () => false)).toBe('copilot')
  })

  it('prefers copilot over claude CLI when both are available', () => {
    expect(detectBridge({ GITHUB_TOKEN: 'tok' }, () => true)).toBe('copilot')
  })

  it('prefers copilot over codex CLI when both are available', () => {
    expect(detectBridge({ GITHUB_TOKEN: 'tok' }, (cmd) => cmd === 'codex')).toBe('copilot')
  })

  it('falls back to api when ANTHROPIC_API_KEY is set and no GITHUB_TOKEN', () => {
    expect(detectBridge({ ANTHROPIC_API_KEY: 'key' }, () => false)).toBe('api')
  })

  it('falls back to api when LLM_API_KEY is set and no GITHUB_TOKEN', () => {
    expect(detectBridge({ LLM_API_KEY: 'key' }, () => false)).toBe('api')
  })

  it('prefers api over claude CLI when API key is set', () => {
    expect(detectBridge({ ANTHROPIC_API_KEY: 'key' }, () => true)).toBe('api')
  })

  it('falls back to claude when no env vars and claude CLI exists', () => {
    expect(detectBridge({}, (cmd) => cmd === 'claude')).toBe('claude')
  })

  it('falls back to codex when no env vars and only codex CLI exists', () => {
    expect(detectBridge({}, (cmd) => cmd === 'codex')).toBe('codex')
  })

  it('prefers claude over codex when both CLIs exist', () => {
    expect(detectBridge({}, () => true)).toBe('claude')
  })

  it('returns stub when nothing is available', () => {
    expect(detectBridge({}, () => false)).toBe('stub')
  })
})
