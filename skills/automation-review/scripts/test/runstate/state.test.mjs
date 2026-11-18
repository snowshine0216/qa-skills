import { describe, it, expect } from 'vitest'
import { STATES, canTransition, transition, newRun } from '../../lib/runstate/state.mjs'

const AT = '2026-11-18T02:00:00Z'

describe('state machine', () => {
  it('lists the spec states in order', () => {
    expect(STATES.slice(0, 4)).toEqual(['created', 'gathered', 'extracted', 'decided-by-rules'])
    expect(STATES.at(-1)).toBe('re-rendered')
  })

  it.each([
    ['created', 'gathered', true],
    ['gathered', 'extracted', true],
    ['extracted', 'decided-by-rules', true],
    ['created', 'extracted', false],
    ['extracted', 'gathered', false],
    ['gathered', 'gathered', false],
    ['handed-off', 'awaiting-hand', true],
    ['nonsense', 'gathered', false],
    // TRACER-ONLY (T6): render straight after the rules until judgment lands (T11).
    ['decided-by-rules', 'rendered', true],
    ['extracted', 'rendered', false],
    ['gathered', 'rendered', false],
    ['decided-by-rules', 'awaiting-judgment', true],
    ['decided-by-rules', 'extracted', false],
    ['synthesized', 'rendered', true],
    ['rendered', 'handed-off', true],
    ['rendered', 'extracted', false],
  ])('%s → %s is %s', (from, to, ok) => {
    expect(canTransition(from, to)).toBe(ok)
  })
})

describe('newRun / transition', () => {
  const run = newRun({ runId: 'reporteditor:2026-11-18', profile: 'reporteditor', reviewDate: '2026-11-18', timeZone: 'Asia/Shanghai', at: AT })

  it('starts in created with no errors', () => {
    expect(run).toMatchObject({ apiVersion: 'automation-review/v1', state: 'created', errors: [], phases: [] })
    expect(run.history).toEqual([{ state: 'created', at: AT }])
  })

  it('returns a new run for a legal transition and leaves the input untouched', () => {
    const next = transition(run, 'gathered', AT)
    expect(next.ok).toBe(true)
    expect(next.run.state).toBe('gathered')
    expect(next.run.history.map((h) => h.state)).toEqual(['created', 'gathered'])
    expect(run.state).toBe('created')
  })

  it('allows decided-by-rules → rendered (tracer-only edge) and rejects extracted → rendered', () => {
    const decided = ['gathered', 'extracted', 'decided-by-rules'].reduce((r, s) => transition(r, s, AT).run, run)
    const next = transition(decided, 'rendered', AT)
    expect(next.ok).toBe(true)
    expect(next.run.history.map((h) => h.state)).toEqual(['created', 'gathered', 'extracted', 'decided-by-rules', 'rendered'])
    const extracted = ['gathered', 'extracted'].reduce((r, s) => transition(r, s, AT).run, run)
    expect(transition(extracted, 'rendered', AT)).toEqual({ ok: false, error: 'illegal transition extracted → rendered' })
  })

  it('rejects an illegal transition with a message', () => {
    const next = transition(run, 'extracted', AT)
    expect(next.ok).toBe(false)
    expect(next.error).toMatch(/created → extracted/)
  })
})
