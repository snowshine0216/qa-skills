import { describe, it, expect } from 'vitest'
import { buildPreamble } from '../../lib/browser-session/strategyTestPreamble.mjs'

describe('strategyTestPreamble.buildPreamble', () => {
  const RUN_DIR = '/tmp/output/strategy-test/runs/abc-123'

  it('returns a non-empty markdown string when runDir is provided', () => {
    const out = buildPreamble({ runDir: RUN_DIR })
    expect(typeof out).toBe('string')
    expect(out.length).toBeGreaterThan(0)
  })

  it('starts with a markdown level-2 heading "## Preflight"', () => {
    const out = buildPreamble({ runDir: RUN_DIR })
    expect(out.trimStart().startsWith('## Preflight')).toBe(true)
  })

  // Issue #475: this used to instruct `Skill({skill:"strategy-test"})`, which no dispatched
  // subagent can run under either runtime. It was in all 31 spawn manifests of the BCIN-8194
  // pilot and failed in every one; each executor then read the file directly anyway.
  it('points the subagent at the topic map by direct read', () => {
    const out = buildPreamble({ runDir: RUN_DIR })
    expect(out).toContain('Read `skills/strategy-test/SKILL.md`')
    expect(out).toMatch(/Topic Map/i)
  })

  it('never instructs a Skill() invocation — subagents have no Skill tool', () => {
    expect(buildPreamble({ runDir: RUN_DIR })).not.toMatch(/Invoke `Skill\(/)
  })

  it('warns against reading the whole strategy-test tree (lazy contract)', () => {
    const out = buildPreamble({ runDir: RUN_DIR })
    expect(out).toMatch(/Do NOT read the whole tree/i)
  })

  it('embeds the absolute STRATEGY_TEST_RUN_DIR path verbatim', () => {
    const out = buildPreamble({ runDir: RUN_DIR })
    expect(out).toContain(`STRATEGY_TEST_RUN_DIR = ${RUN_DIR}`)
  })

  it('shows the capture-finding bash invocation that quotes the run-dir path', () => {
    const out = buildPreamble({ runDir: RUN_DIR })
    expect(out).toContain('strategy-test-run capture-finding')
    expect(out).toContain(`"${RUN_DIR}"`)
    expect(out).toContain('--from-file')
    expect(out).toContain('--json')
  })

  it('throws when runDir is missing or not a string', () => {
    expect(() => buildPreamble({})).toThrow(/runDir/)
    expect(() => buildPreamble({ runDir: '' })).toThrow(/runDir/)
    expect(() => buildPreamble({ runDir: 42 })).toThrow(/runDir/)
  })

  it('is deterministic for the same input', () => {
    const a = buildPreamble({ runDir: RUN_DIR })
    const b = buildPreamble({ runDir: RUN_DIR })
    expect(a).toBe(b)
  })
})
