// causation.json validation (SPEC-feature-delivery §5.3 method 1, §11): only a proven regression with an
// introducing candidate (inside the first bad window when that is recorded) is a validated introducing PR.
// Shapes follow the real customer-defect-analysis outputs read on 2026-11-24 (schema versions 1 and 2).
import { describe, expect, it } from 'vitest'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { causationRow, parsePrUrl, validateCausation } from '../../../lib/readers/delivery/causation.mjs'

const INTRODUCING = { url: 'https://github.com/mstr-kiai/server/pull/12147', role: 'introducing', mergeDate: '2026-05-19', withinFirstBadWindow: true, parentDiffEvidence: ['x'] }
const REPAIR = { url: 'https://github.com/mstr-kiai/server/pull/13060', role: 'repair', evidence: ['y'] }
// BCVE-10283 (schema 1), the only proven regression on 2026-11-24.
const PROVEN_V1 = { schemaVersion: 1, scopeDomain: 'product-code', changeStatus: 'proven-regression', causalStatus: 'established', candidateChanges: [INTRODUCING, REPAIR] }
const OWNERS = ['mstr-kiai', 'mstr-modules']
const v2 = (extra) => ({ schemaVersion: 2, scopeDomain: 'product-code', failureLayer: 'server', candidateChanges: [], ...extra })

describe('validateCausation', () => {
  it('schema 1, proven + introducing → valid with the PR, statuses and schema version', () => {
    expect(validateCausation(PROVEN_V1, OWNERS)).toEqual({
      ok: true, schemaVersion: 1, changeStatus: 'proven-regression', causalStatus: 'established',
      introducing: { repo: 'mstr-kiai/server', number: 12147, url: 'https://github.com/mstr-kiai/server/pull/12147', mergeDate: '2026-05-19' },
    })
  })

  it('schema 2 with the same proof is valid too; withinFirstBadWindow may be absent', () => {
    const { withinFirstBadWindow: _w, ...noWindow } = INTRODUCING
    expect(validateCausation(v2({ changeStatus: 'proven-regression', causalStatus: 'established', candidateChanges: [noWindow] }), OWNERS)).toMatchObject({ ok: true, schemaVersion: 2 })
  })

  it('related, suspected and unresolved never attribute; each says why', () => {
    const related = { url: 'https://github.com/mstr-kiai/server/pull/1', role: 'related' }
    expect(validateCausation(v2({ changeStatus: 'no-regression-evidence', causalStatus: 'established', candidateChanges: [related] }), OWNERS)).toEqual({ ok: false, reason: 'no-regression-evidence' })
    expect(validateCausation(v2({ changeStatus: 'suspected-regression', causalStatus: 'unproven' }), OWNERS)).toEqual({ ok: false, reason: 'suspected-regression' })
    expect(validateCausation(v2({ changeStatus: 'unresolved', causalStatus: 'unresolved' }), OWNERS)).toEqual({ ok: false, reason: 'unresolved' })
    expect(validateCausation({ ...PROVEN_V1, candidateChanges: [REPAIR, { ...INTRODUCING, role: 'related' }] }, OWNERS)).toEqual({ ok: false, reason: 'no-introducing-change' })
  })

  it('an introducing change outside the first bad window, a bad PR url, two introducing PRs or another schema is invalid', () => {
    expect(validateCausation({ ...PROVEN_V1, candidateChanges: [{ ...INTRODUCING, withinFirstBadWindow: false }] }, OWNERS)).toEqual({ ok: false, reason: 'outside-first-bad-window' })
    expect(validateCausation({ ...PROVEN_V1, candidateChanges: [{ ...INTRODUCING, url: 'https://example.com/pull/1' }] }, OWNERS)).toEqual({ ok: false, reason: 'bad-pr-url' })
    expect(validateCausation({ ...PROVEN_V1, candidateChanges: [INTRODUCING, { ...INTRODUCING, url: 'https://github.com/mstr-kiai/server/pull/2' }] }, OWNERS)).toEqual({ ok: false, reason: 'several-introducing-changes' })
    expect(validateCausation({ ...PROVEN_V1, schemaVersion: 3 }, OWNERS)).toEqual({ ok: false, reason: 'unsupported-schema' })
    expect(validateCausation(null, OWNERS)).toEqual({ ok: false, reason: 'not-an-object' })
  })

  it('S1: an introducing PR outside githubOwners is foreign-repo (never read, never attributed)', () => {
    const foreign = { ...INTRODUCING, url: 'https://github.com/attacker/x/pull/1' }
    expect(validateCausation({ ...PROVEN_V1, candidateChanges: [foreign] }, OWNERS)).toEqual({ ok: false, reason: 'foreign-repo' })
    expect(validateCausation(PROVEN_V1, [])).toEqual({ ok: false, reason: 'foreign-repo' })
  })
})

describe('parsePrUrl', () => {
  it('reads owner/repo and the number from a GitHub pull URL only', () => {
    expect(parsePrUrl('https://github.com/mstr-kiai/server/pull/12147')).toEqual({ repo: 'mstr-kiai/server', number: 12147 })
    expect(parsePrUrl('https://github.com/mstr-kiai/server/pull/12147/files')).toEqual({ repo: 'mstr-kiai/server', number: 12147 })
    expect(parsePrUrl('https://github.com/mstr-kiai/server/issues/1')).toBeNull()
    expect(parsePrUrl(42)).toBeNull()
  })
})

describe('causationRow', () => {
  it('one delivery-causation row per defect: the introducing PR with its title keys; a valid ledger row', () => {
    const causation = validateCausation(PROVEN_V1, OWNERS)
    const row = causationRow({ defectKey: 'BCVE-10283', causation, title: 'BCIN-9100: export with the template index (BCIN-9101)', readAt: '2026-11-24T08:00:00.000Z' })
    expect(row).toMatchObject({
      id: 'delivery-causation:BCVE-10283', lane: 'delivery-causation', date: '2026-05-19', project: 'BCVE',
      facts: {
        defectKey: 'BCVE-10283', changeStatus: 'proven-regression', causalStatus: 'established', schemaVersion: 1,
        introducingPr: { repo: 'mstr-kiai/server', number: 12147, url: 'https://github.com/mstr-kiai/server/pull/12147', title: 'BCIN-9100: export with the template index (BCIN-9101)', keys: ['BCIN-9100', 'BCIN-9101'] },
      },
      source: { kind: 'delivery-causation', ref: 'customer-defect-analysis:BCVE-10283' },
    })
    expect(validateRow(row)).toEqual({ ok: true, errors: [] })
  })

  it('a title that could not be read is null with no keys (the defect then attributes by jira only)', () => {
    const row = causationRow({ defectKey: 'BCVE-10283', causation: validateCausation(PROVEN_V1, OWNERS), title: null, readAt: '2026-11-24T08:00:00.000Z' })
    expect(row.facts.introducingPr).toMatchObject({ title: null, keys: [] })
  })
})
