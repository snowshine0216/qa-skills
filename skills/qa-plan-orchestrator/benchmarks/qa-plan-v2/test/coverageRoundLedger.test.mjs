import { describe, it, expect } from 'vitest'
import { validateLedger, canOpenRound, appendRound, closeRound, LedgerError } from '../lib/coverageRoundLedger.mjs'

const CTX_SHA = 'c'.repeat(64)
const CTX_SHA_2 = 'd'.repeat(64)
const TELE_SHA = 'e'.repeat(64)
const SCORE_SHA = 'f'.repeat(64)

function emptyLedger() {
  return { schema_version: 1, feature_id: 'BCIN-8337', max_rounds: 2, rounds: [] }
}

function openRound1(overrides = {}) {
  return {
    round: 1,
    kind: 'source-expansion',
    status: 'open',
    context_path: 'context/coverage_repair_context_round-1.json',
    context_sha256: CTX_SHA,
    telemetry_path: null,
    telemetry_sha256: null,
    started_at: '2026-07-14T10:00:00.000Z',
    finished_at: null,
    score_bundle_path: null,
    score_bundle_sha256: null,
    ...overrides,
  }
}

function openRound2(overrides = {}) {
  return {
    round: 2,
    kind: 'telemetry-repair',
    status: 'open',
    context_path: 'context/coverage_repair_context_round-2.json',
    context_sha256: CTX_SHA_2,
    telemetry_path: 'eval/coverage_telemetry_round-2.json',
    telemetry_sha256: TELE_SHA,
    started_at: '2026-07-14T12:00:00.000Z',
    finished_at: null,
    score_bundle_path: null,
    score_bundle_sha256: null,
    ...overrides,
  }
}

describe('validateLedger — schema and contiguity', () => {
  it('accepts a fresh empty ledger', () => {
    expect(validateLedger(emptyLedger())).toEqual({ valid: true, errors: [] })
  })

  it('accepts a valid open round-1 row', () => {
    const ledger = { ...emptyLedger(), rounds: [openRound1()] }
    expect(validateLedger(ledger)).toEqual({ valid: true, errors: [] })
  })

  it('rejects non-contiguous round numbers', () => {
    const ledger = { ...emptyLedger(), rounds: [openRound1({ round: 2 })] }
    expect(validateLedger(ledger).valid).toBe(false)
  })

  it('rejects a row whose kind does not match its round number', () => {
    const ledger = { ...emptyLedger(), rounds: [openRound1({ kind: 'telemetry-repair' })] }
    expect(validateLedger(ledger).valid).toBe(false)
  })

  it('rejects an illegal status value', () => {
    const ledger = { ...emptyLedger(), rounds: [openRound1({ status: 'pending' })] }
    expect(validateLedger(ledger).valid).toBe(false)
  })

  it('rejects more than max_rounds rows', () => {
    const ledger = {
      ...emptyLedger(),
      rounds: [
        openRound1({ status: 'scored', finished_at: '2026-07-14T11:00:00.000Z', score_bundle_path: 'eval/score_bundle_r1.json', score_bundle_sha256: SCORE_SHA }),
        openRound2({ status: 'scored', finished_at: '2026-07-14T13:00:00.000Z', score_bundle_path: 'eval/score_bundle_r2.json', score_bundle_sha256: SCORE_SHA }),
        openRound1({ round: 3, kind: 'source-expansion' }),
      ],
    }
    expect(validateLedger(ledger).valid).toBe(false)
  })
})

describe('validateLedger — round-specific telemetry fields', () => {
  it('rejects round 1 with non-null telemetry fields', () => {
    const ledger = { ...emptyLedger(), rounds: [openRound1({ telemetry_path: 'eval/telemetry.json', telemetry_sha256: TELE_SHA })] }
    expect(validateLedger(ledger).valid).toBe(false)
  })

  it('rejects round 2 with null telemetry fields (no prior score)', () => {
    const ledger = {
      ...emptyLedger(),
      rounds: [
        openRound1({ status: 'scored', finished_at: '2026-07-14T11:00:00.000Z', score_bundle_path: 'eval/score_bundle_r1.json', score_bundle_sha256: SCORE_SHA }),
        openRound2({ telemetry_path: null, telemetry_sha256: null }),
      ],
    }
    expect(validateLedger(ledger).valid).toBe(false)
  })
})

describe('validateLedger — status field legality', () => {
  it('rejects an open row with non-null finish/score fields', () => {
    const ledger = { ...emptyLedger(), rounds: [openRound1({ finished_at: '2026-07-14T11:00:00.000Z' })] }
    expect(validateLedger(ledger).valid).toBe(false)
  })

  it('rejects a scored row missing finish/score fields', () => {
    const ledger = { ...emptyLedger(), rounds: [openRound1({ status: 'scored' })] }
    expect(validateLedger(ledger).valid).toBe(false)
  })

  it('rejects an aborted row with non-null score fields', () => {
    const ledger = {
      ...emptyLedger(),
      rounds: [openRound1({ status: 'aborted', finished_at: '2026-07-14T11:00:00.000Z', score_bundle_path: 'eval/score_bundle_r1.json', score_bundle_sha256: SCORE_SHA })],
    }
    expect(validateLedger(ledger).valid).toBe(false)
  })

  it('accepts an aborted row with finished_at set and null score fields', () => {
    const ledger = { ...emptyLedger(), rounds: [openRound1({ status: 'aborted', finished_at: '2026-07-14T11:00:00.000Z' })] }
    expect(validateLedger(ledger).valid).toBe(true)
  })

  it('rejects a malformed context_sha256 digest', () => {
    const ledger = { ...emptyLedger(), rounds: [openRound1({ context_sha256: 'not-a-digest' })] }
    expect(validateLedger(ledger).valid).toBe(false)
  })
})

describe('canOpenRound', () => {
  it('allows round 1 on an empty ledger', () => {
    expect(canOpenRound(emptyLedger(), 1)).toBe(true)
  })

  it('refuses round 2 before round 1 has been appended', () => {
    expect(canOpenRound(emptyLedger(), 2)).toBe(false)
  })

  it('refuses any round once max_rounds is reached', () => {
    const ledger = {
      ...emptyLedger(),
      rounds: [
        openRound1({ status: 'scored', finished_at: '2026-07-14T11:00:00.000Z', score_bundle_path: 'eval/score_bundle_r1.json', score_bundle_sha256: SCORE_SHA }),
        openRound2({ status: 'scored', finished_at: '2026-07-14T13:00:00.000Z', score_bundle_path: 'eval/score_bundle_r2.json', score_bundle_sha256: SCORE_SHA }),
      ],
    }
    expect(canOpenRound(ledger, 3)).toBe(false)
  })

  it('refuses opening a second round while the first is still open', () => {
    const ledger = { ...emptyLedger(), rounds: [openRound1()] }
    expect(canOpenRound(ledger, 2)).toBe(false)
  })
})

describe('appendRound — atomic round-opening', () => {
  it('opens round 1 and returns a new ledger, leaving the original untouched', () => {
    const ledger = emptyLedger()
    const next = appendRound(ledger, openRound1())
    expect(ledger.rounds).toEqual([])
    expect(next.rounds).toEqual([openRound1()])
  })

  it('throws when appending round 2 while round 1 is still open', () => {
    const ledger = appendRound(emptyLedger(), openRound1())
    expect(() => appendRound(ledger, openRound2())).toThrow(LedgerError)
  })

  it('throws when appending a third round', () => {
    let ledger = appendRound(emptyLedger(), openRound1())
    ledger = closeRound(ledger, 1, { status: 'scored', finished_at: '2026-07-14T11:00:00.000Z', score_bundle_path: 'eval/score_bundle_r1.json', score_bundle_sha256: SCORE_SHA })
    ledger = appendRound(ledger, openRound2())
    ledger = closeRound(ledger, 2, { status: 'scored', finished_at: '2026-07-14T13:00:00.000Z', score_bundle_path: 'eval/score_bundle_r2.json', score_bundle_sha256: SCORE_SHA })
    expect(() => appendRound(ledger, openRound1({ round: 3, kind: 'source-expansion' }))).toThrow(LedgerError)
  })

  it('throws when appending round 2 without a prior score (no telemetry)', () => {
    let ledger = appendRound(emptyLedger(), openRound1())
    ledger = closeRound(ledger, 1, { status: 'scored', finished_at: '2026-07-14T11:00:00.000Z', score_bundle_path: 'eval/score_bundle_r1.json', score_bundle_sha256: SCORE_SHA })
    expect(() => appendRound(ledger, openRound2({ telemetry_path: null, telemetry_sha256: null }))).toThrow(LedgerError)
  })

  it('still permits round 2 as the final slot after round 1 was aborted, given telemetry is present', () => {
    let ledger = appendRound(emptyLedger(), openRound1())
    ledger = closeRound(ledger, 1, { status: 'aborted', finished_at: '2026-07-14T11:00:00.000Z' })
    const next = appendRound(ledger, openRound2())
    expect(next.rounds).toHaveLength(2)
    expect(next.rounds[1].status).toBe('open')
  })

  it('counts an aborted round toward the two-slot maximum', () => {
    let ledger = appendRound(emptyLedger(), openRound1())
    ledger = closeRound(ledger, 1, { status: 'aborted', finished_at: '2026-07-14T11:00:00.000Z' })
    ledger = closeRound(appendRound(ledger, openRound2()), 2, { status: 'aborted', finished_at: '2026-07-14T13:00:00.000Z' })
    expect(canOpenRound(ledger, 3)).toBe(false)
    expect(() => appendRound(ledger, openRound1({ round: 3 }))).toThrow(LedgerError)
  })

  it('treats a byte-identical infrastructure retry as a no-op (does not append a duplicate row)', () => {
    const ledger = appendRound(emptyLedger(), openRound1())
    const retried = appendRound(ledger, openRound1())
    expect(retried).toEqual(ledger)
    expect(retried.rounds).toHaveLength(1)
  })

  it('rejects a retry for the same round with a different context digest (not byte-identical)', () => {
    const ledger = appendRound(emptyLedger(), openRound1())
    expect(() => appendRound(ledger, openRound1({ context_sha256: CTX_SHA_2 }))).toThrow(LedgerError)
  })

  it('treats a retry with only a different started_at as a no-op (wall-clock retry, same identity)', () => {
    const ledger = appendRound(emptyLedger(), openRound1({ started_at: '2026-07-14T10:00:00.000Z' }))
    const retried = appendRound(ledger, openRound1({ started_at: '2026-07-14T10:05:32.118Z' }))
    expect(retried).toEqual(ledger)
    expect(retried.rounds).toHaveLength(1)
    expect(retried.rounds[0].started_at).toBe('2026-07-14T10:00:00.000Z')
  })

  it('still rejects a same-round row with a different context digest even when started_at also differs', () => {
    const ledger = appendRound(emptyLedger(), openRound1({ started_at: '2026-07-14T10:00:00.000Z' }))
    expect(() =>
      appendRound(ledger, openRound1({ started_at: '2026-07-14T10:05:32.118Z', context_sha256: CTX_SHA_2 })),
    ).toThrow(LedgerError)
  })
})

describe('closeRound', () => {
  it('closes an open round as scored with all finish/score fields set', () => {
    const ledger = appendRound(emptyLedger(), openRound1())
    const next = closeRound(ledger, 1, {
      status: 'scored',
      finished_at: '2026-07-14T11:00:00.000Z',
      score_bundle_path: 'eval/score_bundle_r1.json',
      score_bundle_sha256: SCORE_SHA,
    })
    expect(next.rounds[0]).toMatchObject({ status: 'scored', finished_at: '2026-07-14T11:00:00.000Z', score_bundle_path: 'eval/score_bundle_r1.json', score_bundle_sha256: SCORE_SHA })
    expect(ledger.rounds[0].status).toBe('open') // original untouched
  })

  it('closes an open round as aborted with finished_at set and null score fields', () => {
    const ledger = appendRound(emptyLedger(), openRound1())
    const next = closeRound(ledger, 1, { status: 'aborted', finished_at: '2026-07-14T11:00:00.000Z' })
    expect(next.rounds[0]).toMatchObject({ status: 'aborted', finished_at: '2026-07-14T11:00:00.000Z', score_bundle_path: null, score_bundle_sha256: null })
  })

  it('throws on context digest drift', () => {
    const ledger = appendRound(emptyLedger(), openRound1())
    expect(() =>
      closeRound(ledger, 1, { status: 'scored', finished_at: '2026-07-14T11:00:00.000Z', score_bundle_path: 'eval/score_bundle_r1.json', score_bundle_sha256: SCORE_SHA, context_sha256: CTX_SHA_2 }),
    ).toThrow(LedgerError)
  })

  it('throws when closing a round that does not exist', () => {
    expect(() => closeRound(emptyLedger(), 1, { status: 'scored', finished_at: 'x', score_bundle_path: 'p', score_bundle_sha256: SCORE_SHA })).toThrow(LedgerError)
  })

  it('throws when closing a round that is not currently open', () => {
    let ledger = appendRound(emptyLedger(), openRound1())
    ledger = closeRound(ledger, 1, { status: 'scored', finished_at: '2026-07-14T11:00:00.000Z', score_bundle_path: 'eval/score_bundle_r1.json', score_bundle_sha256: SCORE_SHA })
    expect(() => closeRound(ledger, 1, { status: 'aborted', finished_at: '2026-07-14T12:00:00.000Z' })).toThrow(LedgerError)
  })
})
