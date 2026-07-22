// Characterization tests for the pure probe-result-parsing leaf extracted out
// of uxAccessProbe.mjs (batch-6). These pin the SAME behavior the function
// had while it lived in uxAccessProbe.mjs — see
// scripts/test/uxEvidence/uxAccessProbe.test.mjs's "parseProbeResult (pure)"
// describe block (still importing from uxAccessProbe.mjs's back-compat
// re-export, ADR 0026) for the pre-existing pinned contract; this file
// additionally pins the leaf's own physical-home import.
import { describe, it, expect } from 'vitest'
import { parseProbeResult } from '../../lib/uxEvidence/probeResultParser.mjs'

const AUTHED = { tier: 'mcp', reached: true, pathname: '/design/abc/Design', hasEmailInput: false, bodyText: 'Canvas' }
const WALLED = { tier: 'browser', reached: true, pathname: '/email_only', hasEmailInput: true, bodyText: 'Log in to Figma to continue' }

describe('parseProbeResult (pure)', () => {
  it('maps a reached authenticated probe onto the evaluateAuthMarkers shape', () => {
    expect(parseProbeResult(JSON.stringify(AUTHED))).toEqual({
      probe: { pathname: '/design/abc/Design', hasEmailInput: false, bodyText: 'Canvas' },
      failure: null,
    })
  })

  it('maps a reached login-walled probe to a probe (NOT a failure) so the halt says "login wall"', () => {
    const { probe, failure } = parseProbeResult(JSON.stringify(WALLED))
    expect(failure).toBeNull()
    expect(probe).toEqual({ pathname: '/email_only', hasEmailInput: true, bodyText: 'Log in to Figma to continue' })
  })

  it('maps reached:false to a null probe + a tier-tagged failure (never reached)', () => {
    const { probe, failure } = parseProbeResult(JSON.stringify({ tier: 'browser', reached: false, failure: 'no window opened' }))
    expect(probe).toBeNull()
    expect(failure).toBe('browser: no window opened')
  })

  it('tolerates a fenced ```json block (agents wrap output)', () => {
    const { probe, failure } = parseProbeResult('```json\n' + JSON.stringify(AUTHED) + '\n```')
    expect(failure).toBeNull()
    expect(probe.pathname).toBe('/design/abc/Design')
  })

  it('recovers the probe object from a prose-wrapped response', () => {
    const { probe, failure } = parseProbeResult(`I reached the design.\n${JSON.stringify(AUTHED)}\nDone.`)
    expect(failure).toBeNull()
    expect(probe.pathname).toBe('/design/abc/Design')
  })

  it('recovery still cannot manufacture a pass — a wrapped login wall stays a wall', () => {
    const { probe } = parseProbeResult(`Here you go:\n${JSON.stringify(WALLED)}`)
    expect(probe).toEqual({ pathname: '/email_only', hasEmailInput: true, bodyText: 'Log in to Figma to continue' })
  })

  it('reached:true carrying a failure is probe-invalid, never an authenticated pass', () => {
    const { probe, failure } = parseProbeResult(JSON.stringify({
      tier: 'mcp', reached: true, pathname: '/design/x/Y', failure: 'javascript_tool eval failed - page never rendered',
    }))
    expect(probe).toBeNull()
    expect(failure).toMatch(/^probe-invalid: /)
    expect(failure).toContain('page never rendered')
  })

  it.each([
    ['markers absent entirely', { tier: 'mcp', reached: true, pathname: '/design/x/Y' }],
    ['hasEmailInput missing', { tier: 'mcp', reached: true, pathname: '/design/x/Y', bodyText: '' }],
    ['bodyText missing', { tier: 'mcp', reached: true, pathname: '/design/x/Y', hasEmailInput: false }],
    ['pathname missing', { tier: 'mcp', reached: true, hasEmailInput: false, bodyText: '' }],
  ])('reached:true with %s is probe-invalid — absent markers must not default to "not a wall"', (_label, obj) => {
    const { probe, failure } = parseProbeResult(JSON.stringify(obj))
    expect(probe).toBeNull()
    expect(failure).toMatch(/^probe-invalid: /)
  })

  it('malformed JSON → probe-invalid failure naming the true cause, not a silent null', () => {
    const { probe, failure } = parseProbeResult('{not json')
    expect(probe).toBeNull()
    expect(failure).toMatch(/^probe-invalid: /)
  })

  it('blank output → probe-empty failure', () => {
    expect(parseProbeResult('   ')).toEqual({ probe: null, failure: expect.stringMatching(/^probe-empty/) })
  })

  it('two probe objects → probe-invalid, never silently picking one', () => {
    const text = `${JSON.stringify(WALLED)}\n${JSON.stringify(AUTHED)}`
    const { probe, failure } = parseProbeResult(text)
    expect(probe).toBeNull()
    expect(failure).toMatch(/^probe-invalid: /)
    expect(failure).toContain('2 probe objects')
  })

  it('a reached:false result is not overridden by a trailing authed-looking example', () => {
    const walled = { tier: 'browser', reached: false, failure: 'login wall' }
    const text = `${JSON.stringify(walled)}\nFor reference, an authenticated result would look like:\n${JSON.stringify({ pathname: '/x', hasEmailInput: false, bodyText: 'y' })}`
    const { probe, failure } = parseProbeResult(text)
    expect(probe).toBeNull()
    expect(failure).toBe('browser: login wall')
  })

  it('braces inside bodyText do not skew the object scan', () => {
    const withBraces = { tier: 'mcp', reached: true, pathname: '/x', hasEmailInput: false, bodyText: 'a { nested } object { here }' }
    const { probe, failure } = parseProbeResult(JSON.stringify(withBraces))
    expect(failure).toBeNull()
    expect(probe.bodyText).toBe('a { nested } object { here }')
  })

  it('no JSON object at all → probe-invalid naming the true cause', () => {
    const { probe, failure } = parseProbeResult('nothing but prose here')
    expect(probe).toBeNull()
    expect(failure).toMatch(/^probe-invalid: no JSON probe object/)
  })
})
