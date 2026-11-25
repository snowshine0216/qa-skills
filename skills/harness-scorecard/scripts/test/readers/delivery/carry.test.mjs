// What a partial Jira read keeps from the ledger (H2). Pure: real rows, no mocks.
import { describe, expect, it } from 'vitest'
import { allComplete, carriedJiraRows, familyKeysWith, historyOf } from '../../../lib/readers/delivery/carry.mjs'

const T = [{ from: 'To Do', to: 'In Progress', at: '2026-10-01T08:00:00.000Z' }]
const feature = { id: 'delivery-feature:26.12:BCIN-1', lane: 'delivery-feature', revision: 2, facts: { key: 'BCIN-1', transitions: T, transitionsReason: null, familyKeys: ['BCIN-1', 'BCIN-2'] } }
const defect = (key) => ({ id: `delivery-defect:26.12:BCIN-1:${key}`, lane: 'delivery-defect', revision: 1, facts: { key } })
const customer = { id: 'delivery-customer:26.12:BCIN-9', lane: 'delivery-customer', revision: 1, facts: { key: 'BCIN-9' } }
const STORED = Object.freeze([feature, defect('BCIN-5'), defect('BCIN-6'), customer])

describe('carry (H2)', () => {
  it('allComplete: every search complete', () => {
    expect(allComplete([{ status: 'complete' }, { status: 'complete' }])).toBe(true)
    expect(allComplete([{ status: 'complete' }, { status: 'partial' }])).toBe(false)
  })

  it('historyOf: a readable history wins; an unreadable one takes the stored transitions', () => {
    const read = { key: 'BCIN-1', transitions: [], reason: null, warning: null }
    expect(historyOf(read, STORED)).toBe(read)
    const failed = { key: 'BCIN-1', transitions: null, reason: 'CHANGELOG_UNREADABLE', warning: { code: 'CHANGELOG_FAILED' } }
    expect(historyOf(failed, STORED)).toEqual({ ...failed, transitions: T, reason: null })
    expect(historyOf({ ...failed, key: 'BCIN-3' }, STORED)).toEqual({ ...failed, key: 'BCIN-3' })
  })

  it('familyKeysWith: the stored keys join the read ones only when the family read was partial', () => {
    expect(familyKeysWith('BCIN-1', ['BCIN-1'], STORED, true)).toEqual(['BCIN-1'])
    expect(familyKeysWith('BCIN-1', ['BCIN-1', 'BCIN-10'], STORED, false)).toEqual(['BCIN-1', 'BCIN-2', 'BCIN-10'])
  })

  it('carriedJiraRows: stored rows not emitted, per incomplete lane, without their revision', () => {
    const emitted = [{ ...defect('BCIN-5'), revision: undefined }]
    expect(carriedJiraRows({ stored: STORED, emitted, defectsComplete: true, customersComplete: true })).toEqual([])
    const { revision: _r, ...bare6 } = defect('BCIN-6')
    const { revision: _c, ...bareCustomer } = customer
    expect(carriedJiraRows({ stored: STORED, emitted, defectsComplete: false, customersComplete: true })).toEqual([bare6])
    expect(carriedJiraRows({ stored: STORED, emitted, defectsComplete: true, customersComplete: false })).toEqual([bareCustomer])
  })
})
