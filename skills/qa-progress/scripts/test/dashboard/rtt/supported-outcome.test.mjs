import { it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { refinedFixture } from './fixtures/refined-normalized.mjs'

const unsupported = [undefined, null, '', ' ', 'ai-verify-unknown', 'pass', 'constructor', 'toString', '__proto__']
const assertQualified = f => {
  const record = f.record(), view = f.query()
  expect(record.eligibility).toMatchObject({ state: 'excluded', code: 'VERIFICATION_OUTCOME_UNSUPPORTED' })
  expect(record.eventTime).toBe('2026-10-27T02:00:00.000Z')
  expect(record.summary).toEqual({ passed: 0, failed: 0, blocked: 0, timed: 0, untimed: 0, excluded: 1 })
  expect(view.rtt.selectedIssues).toEqual([])
  expect(view.span.rtt).toMatchObject({ denominator: 0, recordIds: [], reasons: [], completeTotal: null })
  expect(view.rtt.details.some(event => event.selection === 'qualified' &&
    event.gaps.some(gap => gap.code === 'verification-outcome-unsupported' && gap.action))).toBe(true)
  expect(view.untimed).toEqual([])
}

it.each(unsupported)('retains admitted unsupported current outcome %s without a contribution or false untimed', async outcome => {
  const f = await refinedFixture()
  try {
    const original = readFileSync(join(f.root, f.complete.path))
    const descriptor = f.normalized({ item: { outcome } })
    expect(await f.admit([descriptor])).toMatchObject({ accepted: 1, rejected: [] })
    assertQualified(f)
    const item = f.record().sourceRevisions.at(-1).item
    if (outcome === undefined) expect(Object.hasOwn(item, 'outcome')).toBe(false)
    else expect(item.outcome).toBe(outcome)
    const before = f.record()
    await f.admit([descriptor])
    expect(f.record()).toEqual(before)
    expect(readFileSync(join(f.root, f.complete.path))).toEqual(original)
  } finally { f.close() }
})

it.each([[], {}, 7, false])('keeps nontext outcome %j structurally rejected', async outcome => {
  const f = await refinedFixture()
  try {
    const result = await f.admit([f.normalized({ item: { outcome } })])
    expect(result.accepted).toBe(0)
    expect(JSON.stringify(result.rejected)).toContain('INVALID_PROJECTION_SHAPE')
    expect(f.query().span.rtt.denominator).toBe(1)
  } finally { f.close() }
})

it.each([false, true])('current raw authority survives both import orders: %s', async reverse => {
  const f = await refinedFixture()
  try {
    const older = f.normalized({ id: 'older-supported', observedAt: '2026-10-30T00:00:00Z', item: { outcome: 'ai-verify-pass' } })
    const newer = f.normalized({ id: 'newer-unsupported', observedAt: '2026-10-31T00:00:00Z', item: { outcome: null } })
    for (const source of reverse ? [newer, older] : [older, newer]) await f.admit([source])
    assertQualified(f)
    await f.admit([f.normalized({ id: 'newest-supported', observedAt: '2026-11-01T00:00:00Z', item: { outcome: 'ai-verify-failed' } })])
    expect(f.record().eligibility.state).toBe('included')
    expect(f.query().rtt.components.failed).toBe(1)
    expect(f.record().sourceRevisions.some(row => row.item.outcome === null)).toBe(true)
  } finally { f.close() }
})

it('legacy unsupported evidence stays excluded without certifying original proof', async () => {
  const f = await refinedFixture({ admitInitial: false })
  try {
    await f.admit([f.normalized({ inputs: [], item: { outcome: 'constructor' } })])
    const record = f.record()
    expect(record.eligibility).toMatchObject({ state: 'excluded', code: 'VERIFICATION_OUTCOME_UNSUPPORTED' })
    expect(record.rtt.qualification.code).toBe('LEGACY_VERIFICATION_PROOF_UNPROVEN')
    expect(record.summary).toMatchObject({ passed: 0, failed: 0, blocked: 0, timed: 0, excluded: 1 })
  } finally { f.close() }
})
