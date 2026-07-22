// Mirrored leaf test for scripts/lib/phase0/confluenceUrlSeed.mjs.
// applySeedConfluenceUrl's core validate/trim/idempotent-write contract is
// already covered by scripts/test/runPhaseConfluenceUrl.test.mjs (which also
// covers the sibling seed_figma_url + applyRequestModel integration, so it
// stays in place rather than being narrowed). This file adds fresh coverage
// of safeUrlDisplay's credential-redaction behavior in thrown error messages
// — a security property no existing test asserts on.
import { describe, it, expect } from 'vitest'
import { applySeedConfluenceUrl } from '../../lib/phase0/confluenceUrlSeed.mjs'

describe('applySeedConfluenceUrl — safeUrlDisplay redacts credentials/query-string secrets from error messages', () => {
  it('a wrong-scheme URL with a token in the query string shows only scheme://host, never the token', () => {
    const task = {}
    let caught = null
    try {
      applySeedConfluenceUrl(task, 'ftp://confluence.example.com/wiki?token=SUPER_SECRET_TOKEN_123')
    } catch (err) {
      caught = err
    }
    expect(caught).not.toBeNull()
    expect(caught.message).toContain('ftp://confluence.example.com')
    expect(caught.message).not.toContain('SUPER_SECRET_TOKEN_123')
    expect(caught.message).not.toContain('token=')
  })

  it('a structurally-parseable-but-invalid-scheme URL with basic-auth credentials never leaks the credentials', () => {
    const task = {}
    let caught = null
    try {
      applySeedConfluenceUrl(task, 'gopher://user:hunter2@confluence.example.com/page')
    } catch (err) {
      caught = err
    }
    expect(caught).not.toBeNull()
    expect(caught.message).not.toContain('hunter2')
    expect(caught.message).toContain('gopher://confluence.example.com')
  })

  it('a raw value that is not URL-parseable at all is truncated to 50 chars with an ellipsis, not thrown as-is', () => {
    const task = {}
    const garbage = 'not a url at all — just a very long opaque string that keeps going and going past fifty characters'
    let caught = null
    try {
      applySeedConfluenceUrl(task, garbage)
    } catch (err) {
      caught = err
    }
    expect(caught).not.toBeNull()
    expect(caught.message).toContain(`${garbage.slice(0, 50)}…`)
    expect(caught.message).not.toContain(garbage) // the full untruncated string never appears
  })
})
