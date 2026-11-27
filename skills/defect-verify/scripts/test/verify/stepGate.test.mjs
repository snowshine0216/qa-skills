import { describe, it, expect } from 'vitest'
import { gateOf, missingGate } from '../../lib/verify/stepGate.mjs'

const stage = (name, lifecycle, s) => ({ kind: 'stage', stage: name, lifecycle, ts: `2026-11-26T10:${s}.000Z` })
const pair = (name, a, b, closing = 'close') => [stage(name, 'open', a), stage(name, closing, b)]

describe('gateOf', () => {
  it('comment and apply need approve-verdict; browser-confirm needs approve-cases', () => {
    expect(gateOf('comment')).toBe('approve-verdict')
    expect(gateOf('apply')).toBe('approve-verdict')
    expect(gateOf('browser-confirm')).toBe('approve-cases')
  })
  it('every other step has no gate', () => {
    for (const name of ['read-ticket', 'build-inclusion', 'case-list', 'approve-cases', 'verdict', 'approve-verdict', 'batch-dispatch']) {
      expect(gateOf(name)).toBeNull()
    }
  })
})

describe('missingGate', () => {
  it('names the gate when the trace has no gate step', () => {
    expect(missingGate([], 'comment')).toBe('approve-verdict')
    expect(missingGate([], 'browser-confirm')).toBe('approve-cases')
  })
  it('is null once the gate closed ok', () => {
    expect(missingGate(pair('approve-verdict', '00:00', '01:00'), 'apply')).toBeNull()
    expect(missingGate(pair('approve-cases', '00:00', '01:00'), 'browser-confirm')).toBeNull()
  })
  it('names the gate while it is still open, or when it closed failed or skipped', () => {
    expect(missingGate([stage('approve-verdict', 'open', '00:00')], 'comment')).toBe('approve-verdict')
    expect(missingGate(pair('approve-verdict', '00:00', '01:00', 'fail'), 'comment')).toBe('approve-verdict')
    expect(missingGate(pair('approve-verdict', '00:00', '01:00', 'skip'), 'comment')).toBe('approve-verdict')
  })
  it('a reopened gate counts only its last window', () => {
    const reopened = [...pair('approve-verdict', '00:00', '01:00'), stage('approve-verdict', 'open', '02:00')]
    expect(missingGate(reopened, 'comment')).toBe('approve-verdict')
    expect(missingGate([...reopened, stage('approve-verdict', 'close', '03:00')], 'comment')).toBeNull()
  })
  it('an approve-cases close does not open comment', () => {
    expect(missingGate(pair('approve-cases', '00:00', '01:00'), 'comment')).toBe('approve-verdict')
  })
  it('an ungated step is never refused', () => {
    expect(missingGate([], 'verdict')).toBeNull()
  })
  it('a CONFIRM_IN_UI-shaped flow passes every gate in order', () => {
    const flow = ['case-list', 'approve-cases', 'browser-confirm', 'verdict', 'approve-verdict', 'comment', 'apply']
    const result = flow.reduce((acc, name, i) => {
      const refused = missingGate(acc.trace, name)
      return { trace: [...acc.trace, ...pair(name, `${10 + i}:00`, `${10 + i}:30`)], refused: [...acc.refused, ...(refused ? [name] : [])] }
    }, { trace: [], refused: [] })
    expect(result.refused).toEqual([])
  })
})

describe('missingGate by mode (auto-mode A2)', () => {
  it('auto mode needs no gate for any step', () => {
    for (const name of ['comment', 'apply', 'browser-confirm']) expect(missingGate([], name, 'auto')).toBeNull()
  })
  it('interactive mode (and the default) keeps the gates', () => {
    expect(missingGate([], 'comment', 'interactive')).toBe('approve-verdict')
    expect(missingGate([], 'browser-confirm')).toBe('approve-cases')
  })
})
