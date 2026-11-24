// moss.close-reason (SPEC-feature-delivery §5, §5.2, §10 criterion 3) over the rows the real readers make
// from the frozen 2026-11-24 fixtures. BCIN-6386's 6 closed MOSS PRs: #1900, #25611, #1898, #1916 on Will
// Not Fix defects → defect not valid ×4; #939 (10865 Done, closed 01:20:10) then productstrings#17539 by a
// person merged 01:35:40 → replaced; #944 (10936 Done, closed 11-21 10:00) then MOSS's own productstrings#17589
// merged 11-21 19:30 → replaced (rule 2, owner 2026-11-24). The answer-flow tests use the variant
// "#944 without MOSS's later PR" (goldenDelivery.mjs readGoldenAsked944), where #944 stays asked.
import { beforeAll, describe, expect, it } from 'vitest'
import { applyCorrections } from '../../../../../../lib/scorecard-ledger/corrections.mjs'
import { computeOne } from '../../../lib/metrics/compute.mjs'
import { closeReasonUnit } from '../../../lib/metrics/delivery/closeReason.mjs'
import { readGolden, readGoldenAsked944 } from './goldenDelivery.mjs'
import { receipt } from './deliveryFixtures.mjs'

let ROWS, RECEIPTS, ASKED
beforeAll(async () => {
  ({ rows: ROWS, receipts: RECEIPTS } = await readGolden())
  ;({ rows: ASKED } = await readGoldenAsked944())
})

const run = (options = {}, rows = ROWS) => computeOne('moss.close-reason', rows, { receipts: RECEIPTS, release: '26.12', includeUnits: true, ...options })
const codes = (r) => Object.fromEntries(r.byCode.map((c) => [c.code, c.count]))
const unitOf = (r, n) => r.units.find((u) => u.row.facts.number === n)
const ID_944 = 'delivery-pr:26.12:mstr-kiai/workstation-homescreen-admin#944:BCIN-10936'
const answer = (code, reason, at = '2026-11-24T09:00:00.000Z') => ({ id: `c-${code}-${at}`, rowId: ID_944, field: 'facts.mossCloseReason', from: null, to: code, reason, actor: 'owner', at })

describe('moss.close-reason (26.12): golden BCIN-6386', () => {
  it('defect not valid 4, replaced 2, asked 0; labels in spec order', () => {
    const r = run({ filter: { feature: 'BCIN-6386' } })
    expect(r).toMatchObject({ metricId: 'moss.close-reason', kind: 'count', state: 'ok', count: 6, k: 6, n: 6, pending: 0, release: '26.12' })
    expect(r.byCode).toEqual([
      { code: 'wrong-fix', label: 'wrong fix', count: 0 }, { code: 'incomplete', label: 'incomplete', count: 0 },
      { code: 'replaced', label: 'replaced', count: 2 }, { code: 'defect-not-valid', label: 'defect not valid', count: 4 },
      { code: 'other', label: 'other', count: 0 },
    ])
    expect(r.units.filter((u) => u.reason.code === 'defect-not-valid').map((u) => u.row.facts.number).sort((a, b) => a - b)).toEqual([1898, 1900, 1916, 25611])
  })

  it('reasons name the rule: the resolution, the replacing person\'s PR, or MOSS\'s own merged PR', () => {
    const r = run({ filter: { feature: 'BCIN-6386' } })
    expect(unitOf(r, 25611).reason.text).toBe('MOSS web-dossier#25611 closed · BCIN-10868 resolved Will Not Fix')
    expect(unitOf(r, 939).reason).toEqual({ code: 'replaced', text: 'MOSS workstation-homescreen-admin#939 closed 2026-11-18 01:20 UTC · replaced by kawang_mstr productstrings#17539 merged 2026-11-18 01:35 UTC' })
    expect(unitOf(r, 944)).toMatchObject({ hit: true, reason: { code: 'replaced', text: 'MOSS workstation-homescreen-admin#944 closed 2026-11-21 10:00 UTC · replaced by MOSS\'s own productstrings#17589 merged 2026-11-21 19:30 UTC' } })
  })

  it('variant #944 without MOSS\'s later PR: #944 is asked with the close comment', () => {
    const r = run({ filter: { feature: 'BCIN-6386' } }, ASKED)
    expect(codes(r)).toMatchObject({ 'defect-not-valid': 4, replaced: 1 })
    expect(r).toMatchObject({ count: 5, pending: 1 })
    expect(unitOf(r, 944)).toMatchObject({ hit: null, reason: { code: 'asked', text: 'MOSS workstation-homescreen-admin#944 closed · asked in Needs your input · last comment enli_mstr 2026-11-21: "string will update automatically. close PR"' } })
  })

  it('variant: the owner\'s answer for #944 (other + text) moves it to other 1, asked 0, and is marked corrected', () => {
    const corrected = applyCorrections(ASKED, [answer('other', 'strings are generated; the PR was not needed')])
    const r = run({ filter: { feature: 'BCIN-6386' } }, corrected)
    expect(codes(r)).toMatchObject({ 'defect-not-valid': 4, replaced: 1, other: 1 })
    expect(r).toMatchObject({ count: 6, pending: 0, corrected: 1 })
    expect(unitOf(r, 944).reason).toEqual({ code: 'other', text: 'MOSS workstation-homescreen-admin#944 closed · you answered other ("strings are generated; the PR was not needed")' })
  })

  it('an answer never overrides rules 1 and 2; an answer that is not one of the five codes is ignored', () => {
    const on939 = { ...answer('wrong-fix', 'x'), rowId: 'delivery-pr:26.12:mstr-kiai/workstation-homescreen-admin#939:BCIN-10865' }
    const bogus = answer('constructor', 'y')
    const r = run({ filter: { feature: 'BCIN-6386' } }, applyCorrections(ASKED, [on939, bogus]))
    expect(codes(r)).toMatchObject({ replaced: 1, 'wrong-fix': 0 })
    expect(unitOf(r, 944).hit).toBeNull()
    expect(codes(run({ filter: { feature: 'BCIN-6386' } }, applyCorrections(ROWS, [answer('wrong-fix', 'z')])))).toMatchObject({ replaced: 2, 'wrong-fix': 0 })
  })

  it('follows the feature filters; no closed MOSS PR is unavailable; a partial receipt is partial', () => {
    expect(run({ filter: { feature: 'BCIN-6000' } })).toMatchObject({ state: 'unavailable', count: null })
    expect(computeOne('moss.close-reason', ROWS, { receipts: [receipt('26.12', 'partial')], release: '26.12' })).toMatchObject({ state: 'partial', count: 6, pending: 0 })
  })
})

describe('closeReasonUnit (§5.2 order)', () => {
  const prRow = (facts) => ({ id: 'p', facts: { key: 'BCIN-1', repo: 'o/r', number: 1, author: 'svs-moss_mstr', authorClass: 'moss', state: 'closed', closedAt: '2026-11-18T01:20:10Z', closeComment: null, ...facts } })
  const person = (mergedAt, state = 'merged') => ({ repo: 'o/s', number: 2, author: 'kawang_mstr', authorClass: 'person', state, mergedAt })
  const moss = (mergedAt, state = 'merged') => ({ repo: 'o/t', number: 3, author: 'svs-moss_mstr', authorClass: 'moss', state, mergedAt })

  it('an unresolved defect with no later person\'s merge is asked, never defect not valid', () => {
    expect(closeReasonUnit(prRow(), { resolution: null }, [])).toMatchObject({ hit: null, reason: { code: 'asked', text: 'MOSS r#1 closed · asked in Needs your input' } })
  })

  it('rule 2 applies while the defect is unresolved; a person\'s merge before the close is no replacement', () => {
    expect(closeReasonUnit(prRow(), { resolution: null }, [person('2026-11-18T02:00:00Z')]).reason.code).toBe('replaced')
    expect(closeReasonUnit(prRow(), { resolution: 'Done' }, [person('2026-11-18T01:00:00Z')]).reason.code).toBe('asked')
  })

  it('rule 2: another merged MOSS PR for the key is a replacement, merged before or after the close', () => {
    expect(closeReasonUnit(prRow(), { resolution: 'Done' }, [moss('2026-11-19T00:00:00Z')]).reason).toEqual({ code: 'replaced', text: 'MOSS r#1 closed 2026-11-18 01:20 UTC · replaced by MOSS\'s own t#3 merged 2026-11-19 00:00 UTC' })
    expect(closeReasonUnit(prRow(), { resolution: null }, [moss('2026-11-17T00:00:00Z')])).toMatchObject({ hit: true, reason: { code: 'replaced', text: 'MOSS r#1 closed 2026-11-18 01:20 UTC · replaced by MOSS\'s own t#3 merged 2026-11-17 00:00 UTC' } })
  })

  it('rule 2: an open or closed other MOSS PR, or the PR itself, is no replacement', () => {
    expect(closeReasonUnit(prRow(), { resolution: 'Done' }, [moss(null, 'open')]).reason.code).toBe('asked')
    expect(closeReasonUnit(prRow(), { resolution: 'Done' }, [moss(null, 'closed')]).reason.code).toBe('asked')
    const self = { ...prRow().facts, state: 'merged', mergedAt: '2026-11-19T00:00:00Z' }
    expect(closeReasonUnit(prRow(), { resolution: 'Done' }, [self]).reason.code).toBe('asked')
  })

  it('a person\'s later merge is named before MOSS\'s own merged PR', () => {
    const r = closeReasonUnit(prRow(), { resolution: 'Done' }, [moss('2026-11-17T00:00:00Z'), person('2026-11-19T00:00:00Z')])
    expect(r.reason.text).toBe('MOSS r#1 closed 2026-11-18 01:20 UTC · replaced by kawang_mstr s#2 merged 2026-11-19 00:00 UTC')
  })

  it('rule 1 comes first even when a person or MOSS merged later', () => {
    expect(closeReasonUnit(prRow(), { resolution: 'Duplicate' }, [person('2026-11-19T00:00:00Z')]).reason.code).toBe('defect-not-valid')
    expect(closeReasonUnit(prRow(), { resolution: 'Duplicate' }, [moss('2026-11-19T00:00:00Z')]).reason.code).toBe('defect-not-valid')
  })
})
