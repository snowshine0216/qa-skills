import { describe, it, expect } from 'vitest'
import {
  CHECK_STATUSES,
  TERMINAL_CHECK_STATUSES,
  appendCheckEvent,
  hasSufficientEvidence,
  isUnitBlockedBySetup,
  canRunMoreChecks,
  latestEventForCheck,
  latestEventsByCheck,
} from '../../lib/coverage-contract/checkJournal.mjs'

const EVIDENCE = { screenshots: ['scenarios/s1/screenshots/001.png'], console: [], network: [] }

describe('CHECK_STATUSES', () => {
  it('is the closed enum from the spec', () => {
    expect(CHECK_STATUSES).toEqual([
      'pending', 'in_progress', 'pass', 'fail', 'blocked', 'flaky', 'invalidated', 'conditional',
    ])
  })
})

describe('appendCheckEvent — ordering and immutability', () => {
  it('appends in call order, oldest first', () => {
    let journal = []
    journal = appendCheckEvent(journal, { check_id: 'c1', status: 'pending', attempt: 1, generation: 1 })
    journal = appendCheckEvent(journal, { check_id: 'c1', status: 'in_progress', attempt: 1, generation: 1 })
    journal = appendCheckEvent(journal, { check_id: 'c1', status: 'pass', attempt: 1, generation: 1, evidence: EVIDENCE })
    expect(journal.map((e) => e.status)).toEqual(['pending', 'in_progress', 'pass'])
  })

  it('never mutates the journal array passed in — returns a NEW array', () => {
    const original = []
    const next = appendCheckEvent(original, { check_id: 'c1', status: 'pending', attempt: 1, generation: 1 })
    expect(original).toEqual([])
    expect(next).not.toBe(original)
    expect(next.length).toBe(1)
  })

  it('never mutates a non-empty prior journal either', () => {
    const original = [{ check_id: 'c1', status: 'pending', attempt: 1, generation: 1, evidence: null, ts: 't0' }]
    const snapshot = JSON.parse(JSON.stringify(original))
    const next = appendCheckEvent(original, { check_id: 'c1', status: 'in_progress', attempt: 1, generation: 1 })
    expect(original).toEqual(snapshot)
    expect(next).not.toBe(original)
    expect(next.length).toBe(2)
  })

  it('rejects an unknown status', () => {
    expect(() => appendCheckEvent([], { check_id: 'c1', status: 'nope', attempt: 1, generation: 1 }))
      .toThrow(/status/i)
  })

  it('rejects a missing check_id', () => {
    expect(() => appendCheckEvent([], { status: 'pending', attempt: 1, generation: 1 }))
      .toThrow(/check_id/i)
  })
})

describe('appendCheckEvent — attempt/generation fencing', () => {
  it('accepts an append at the same generation as the current max', () => {
    let journal = appendCheckEvent([], { check_id: 'c1', status: 'pending', attempt: 1, generation: 2 })
    journal = appendCheckEvent(journal, { check_id: 'c1', status: 'in_progress', attempt: 1, generation: 2 })
    expect(journal.length).toBe(2)
  })

  it('accepts an append at a NEWER generation than the current max', () => {
    let journal = appendCheckEvent([], { check_id: 'c1', status: 'fail', attempt: 1, generation: 1, evidence: EVIDENCE })
    journal = appendCheckEvent(journal, { check_id: 'c1', status: 'pending', attempt: 1, generation: 2 })
    expect(journal.length).toBe(2)
    expect(journal[1].generation).toBe(2)
  })

  it('REJECTS an append at a STALE (older) generation — throws, does not silently accept', () => {
    const journal = appendCheckEvent([], { check_id: 'c1', status: 'pending', attempt: 1, generation: 3 })
    expect(() => appendCheckEvent(journal, { check_id: 'c1', status: 'pass', attempt: 1, generation: 2, evidence: EVIDENCE }))
      .toThrow(/stale/i)
  })

  it('a rejected append leaves the original journal completely unchanged', () => {
    const journal = appendCheckEvent([], { check_id: 'c1', status: 'pending', attempt: 1, generation: 3 })
    const snapshot = JSON.parse(JSON.stringify(journal))
    try {
      appendCheckEvent(journal, { check_id: 'c1', status: 'pass', attempt: 1, generation: 1, evidence: EVIDENCE })
    } catch { /* expected */ }
    expect(journal).toEqual(snapshot)
  })
})

describe('appendCheckEvent — evidence sufficiency + redaction before terminal transitions', () => {
  it.each(TERMINAL_CHECK_STATUSES)('rejects a terminal status "%s" with no evidence', (status) => {
    expect(() => appendCheckEvent([], { check_id: 'c1', status, attempt: 1, generation: 1 }))
      .toThrow(/evidence/i)
  })

  it('rejects a terminal status with an empty-object evidence payload', () => {
    expect(() => appendCheckEvent([], { check_id: 'c1', status: 'pass', attempt: 1, generation: 1, evidence: {} }))
      .toThrow(/evidence/i)
  })

  it('accepts a non-terminal status with no evidence (pending/in_progress/conditional need none)', () => {
    const journal = appendCheckEvent([], { check_id: 'c1', status: 'pending', attempt: 1, generation: 1 })
    expect(journal[0].status).toBe('pending')
    expect(journal[0].evidence).toBe(null)
  })

  it('redacts secrets inside terminal evidence before storing it', () => {
    const journal = appendCheckEvent([], {
      check_id: 'c1', status: 'fail', attempt: 1, generation: 1,
      evidence: { console: ['authorization: Bearer abc.def.ghi'], network: ['GET https://tec-l-1183620.labs.microstrategy.com/api?authToken=secret123 500'], screenshots: [] },
    })
    expect(journal[0].evidence.console[0]).not.toContain('abc.def.ghi')
    expect(journal[0].evidence.network[0]).not.toContain('secret123')
    expect(journal[0].evidence.network[0]).toContain('[REDACTED_HOST]')
  })
})

describe('isUnitBlockedBySetup / canRunMoreChecks — value vs setup failure', () => {
  it('a value-specific check FAIL is non-blocking — later checks may still run', () => {
    const journal = appendCheckEvent([], {
      check_id: 'value-check-1', kind: 'value', status: 'fail', attempt: 1, generation: 1, evidence: EVIDENCE,
    })
    expect(isUnitBlockedBySetup(journal)).toBe(false)
    expect(canRunMoreChecks(journal)).toBe(true)
    // proves it in practice: a later check can still be appended after the value failure
    expect(() => appendCheckEvent(journal, {
      check_id: 'value-check-2', kind: 'value', status: 'pass', attempt: 1, generation: 1, evidence: EVIDENCE,
    })).not.toThrow()
  })

  it('a shared SETUP check FAIL blocks remaining checks in the unit', () => {
    const journal = appendCheckEvent([], {
      check_id: 'unit-setup', kind: 'setup', status: 'fail', attempt: 1, generation: 1, evidence: EVIDENCE,
    })
    expect(isUnitBlockedBySetup(journal)).toBe(true)
    expect(canRunMoreChecks(journal)).toBe(false)
  })

  it('a setup BLOCKED status also blocks remaining checks', () => {
    const journal = appendCheckEvent([], {
      check_id: 'unit-setup', kind: 'setup', status: 'blocked', attempt: 1, generation: 1, evidence: EVIDENCE,
    })
    expect(isUnitBlockedBySetup(journal)).toBe(true)
  })

  it('a value check has no blocking effect even after a setup PASS', () => {
    let journal = appendCheckEvent([], { check_id: 'unit-setup', kind: 'setup', status: 'pass', attempt: 1, generation: 1, evidence: EVIDENCE })
    journal = appendCheckEvent(journal, { check_id: 'value-check-1', kind: 'value', status: 'fail', attempt: 1, generation: 1, evidence: EVIDENCE })
    expect(canRunMoreChecks(journal)).toBe(true)
  })
})

describe('hasSufficientEvidence', () => {
  it('rejects null/undefined/empty string/empty object', () => {
    expect(hasSufficientEvidence(null)).toBe(false)
    expect(hasSufficientEvidence(undefined)).toBe(false)
    expect(hasSufficientEvidence('')).toBe(false)
    expect(hasSufficientEvidence('   ')).toBe(false)
    expect(hasSufficientEvidence({})).toBe(false)
  })

  it('accepts a non-empty string or object', () => {
    expect(hasSufficientEvidence('observed X instead of Y')).toBe(true)
    expect(hasSufficientEvidence({ observed: 'X' })).toBe(true)
  })
})

describe('latestEventForCheck / latestEventsByCheck', () => {
  it('returns the most recent event for a given check_id', () => {
    let journal = appendCheckEvent([], { check_id: 'c1', status: 'pending', attempt: 1, generation: 1 })
    journal = appendCheckEvent(journal, { check_id: 'c2', status: 'pending', attempt: 1, generation: 1 })
    journal = appendCheckEvent(journal, { check_id: 'c1', status: 'pass', attempt: 1, generation: 1, evidence: EVIDENCE })
    expect(latestEventForCheck(journal, 'c1').status).toBe('pass')
    expect(latestEventForCheck(journal, 'c2').status).toBe('pending')
    expect(latestEventForCheck(journal, 'missing')).toBe(null)
  })

  it('builds a check_id -> latest-event map', () => {
    let journal = appendCheckEvent([], { check_id: 'c1', status: 'pending', attempt: 1, generation: 1 })
    journal = appendCheckEvent(journal, { check_id: 'c1', status: 'pass', attempt: 1, generation: 1, evidence: EVIDENCE })
    const map = latestEventsByCheck(journal)
    expect(map.get('c1').status).toBe('pass')
    expect(map.size).toBe(1)
  })
})
