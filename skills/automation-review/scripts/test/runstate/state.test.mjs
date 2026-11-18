import { describe, it, expect } from 'vitest'
import { STATES, canTransition, transition, newRun } from '../../lib/runstate/state.mjs'

const AT = '2026-11-18T02:00:00Z'

describe('state machine', () => {
  it('lists the spec states in order, with awaiting-repair before judged and awaiting-synthesis before synthesized', () => {
    expect(STATES.slice(0, 4)).toEqual(['created', 'gathered', 'extracted', 'decided-by-rules'])
    expect(STATES.slice(4, 10)).toEqual(['awaiting-judgment', 'awaiting-repair', 'judged', 'awaiting-synthesis', 'synthesized', 'rendered'])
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
    // Skip-judgment edge: --no-judge, or nothing pending after the rules.
    ['decided-by-rules', 'rendered', true],
    ['extracted', 'rendered', false],
    ['gathered', 'rendered', false],
    ['decided-by-rules', 'awaiting-judgment', true],
    ['decided-by-rules', 'extracted', false],
    ['synthesized', 'rendered', true],
    ['rendered', 'handed-off', true],
    ['rendered', 'extracted', false],
    // T12 judgment: one repair round, or straight to judged when every output is valid.
    ['awaiting-judgment', 'awaiting-repair', true],
    ['awaiting-repair', 'judged', true],
    ['awaiting-judgment', 'judged', true],
    ['awaiting-repair', 'awaiting-judgment', false],
    ['awaiting-repair', 'awaiting-repair', false],
    ['awaiting-repair', 'rendered', false],
    ['decided-by-rules', 'awaiting-repair', false],
    // T13 synthesis: judged → awaiting-synthesis → synthesized → rendered; no shortcut.
    ['judged', 'awaiting-synthesis', true],
    ['awaiting-synthesis', 'synthesized', true],
    ['judged', 'rendered', false],
    ['judged', 'synthesized', false],
    ['awaiting-synthesis', 'rendered', false],
    ['awaiting-synthesis', 'judged', false],
    ['awaiting-repair', 'awaiting-synthesis', false],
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

  it('allows decided-by-rules → rendered (skip-judgment edge) and rejects extracted → rendered', () => {
    const decided = ['gathered', 'extracted', 'decided-by-rules'].reduce((r, s) => transition(r, s, AT).run, run)
    const next = transition(decided, 'rendered', AT)
    expect(next.ok).toBe(true)
    expect(next.run.history.map((h) => h.state)).toEqual(['created', 'gathered', 'extracted', 'decided-by-rules', 'rendered'])
    const extracted = ['gathered', 'extracted'].reduce((r, s) => transition(r, s, AT).run, run)
    expect(transition(extracted, 'rendered', AT)).toEqual({ ok: false, error: 'illegal transition extracted → rendered' })
  })

  it('moves decided-by-rules → awaiting-judgment, and awaiting-judgment may not render directly', () => {
    const decided = ['gathered', 'extracted', 'decided-by-rules'].reduce((r, s) => transition(r, s, AT).run, run)
    const waiting = transition(decided, 'awaiting-judgment', AT)
    expect(waiting.ok).toBe(true)
    expect(waiting.run.state).toBe('awaiting-judgment')
    expect(transition(waiting.run, 'rendered', AT)).toEqual({ ok: false, error: 'illegal transition awaiting-judgment → rendered' })
    expect(transition(waiting.run, 'judged', AT).ok).toBe(true)
  })

  it('rejects an illegal transition with a message', () => {
    const next = transition(run, 'extracted', AT)
    expect(next.ok).toBe(false)
    expect(next.error).toMatch(/created → extracted/)
  })
})
