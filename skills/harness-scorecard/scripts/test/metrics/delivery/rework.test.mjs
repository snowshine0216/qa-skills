// rework.time and rework.by-fixer (SPEC-feature-delivery §5, §5.1, §10 criterion 3) over the rows the real
// readers make from the frozen 2026-11-24 fixtures (goldenDelivery.mjs). By hand, BCIN-6386's Done defects:
//   10864 created 07:10Z 11-17 → react-report-editor#1899 merged 03:10Z 11-18 = 20 h = 0.8333 d (MOSS)
//   10865 created 07:40Z 11-17 → productstrings#17539 (kawang_mstr) merged 01:35:40Z 11-18 = 0.74699 d
//         (by hand, MOSS PR closed: homescreen-admin#939 closed 01:20:10Z)
//   10866 08:05Z 11-17 → #1901 02:05Z 11-19 = 1.75 d · 10875 06:15Z 11-18 → mojojs#10798 06:15Z 11-19 = 1 d
//   10887 11:30Z 11-18 → #1910 11:30Z 11-20 = 2 d · 10936 07:30Z 11-20 → productstrings#17589 19:30Z 11-21 = 1.5 d
//   sorted 0.747, 0.833, 1, 1.5, 1.75, 2 → median 1.25, p75 1.5 + 0.75 × 0.25 = 1.6875.
// BCIN-6000: 6150 and 6180 Done with no PR (Jira resolution date), 6160 unresolved, 6170 Duplicate.
import { beforeAll, describe, expect, it } from 'vitest'
import { computeOne } from '../../../lib/metrics/compute.mjs'
import { fixerClass } from '../../../lib/metrics/delivery/prUnits.mjs'
import { readGolden } from './goldenDelivery.mjs'

let ROWS, RECEIPTS
beforeAll(async () => { ({ rows: ROWS, receipts: RECEIPTS } = await readGolden()) })

const run = (id, options = {}, rows = ROWS) => computeOne(id, rows, { receipts: RECEIPTS, release: '26.12', includeUnits: true, ...options })
const daysOf = (r) => Object.fromEntries(r.units.filter((u) => u.hit).map((u) => [u.row.facts.key, u.detail.days]))
const reasonOf = (r, key) => [...r.units, ...(r.leftOut ?? [])].find((u) => u.row.facts.key === key)?.reason.text
const H = 3600000 / 86400000

describe('rework.time (26.12)', () => {
  it('golden BCIN-6386: per defect = latest merged PR − created; median 1.25 d, p75 1.6875 d, n 6', () => {
    const r = run('rework.time', { filter: { feature: 'BCIN-6386' } })
    expect(r).toMatchObject({ metricId: 'rework.time', kind: 'duration', state: 'ok', n: 6, pending: 0, unit: 'd', release: '26.12' })
    expect(r.median).toBeCloseTo(1.25, 9)
    expect(r.p75).toBeCloseTo(1.6875, 9)
    const days = daysOf(r)
    expect(days['BCIN-10864']).toBeCloseTo(20 * H, 9)
    expect(days['BCIN-10865']).toBeCloseTo((17 * 3600 + 55 * 60 + 40) / 86400, 9)
    expect(days).toMatchObject({ 'BCIN-10866': 1.75, 'BCIN-10875': 1, 'BCIN-10887': 2, 'BCIN-10936': 1.5 })
    expect(reasonOf(r, 'BCIN-10864')).toBe('BCIN-10864 created 2026-11-17 → react-report-editor#1899 merged 2026-11-18: 0.8 days')
    expect(r.leftOut).toHaveLength(8)
    expect(reasonOf(r, 'BCIN-10867')).toBe('resolved Will Not Fix: not rework')
  })

  it('no merged PR: the Jira resolution date, said so in the reason; unresolved is pending', () => {
    const r = run('rework.time')
    expect(r).toMatchObject({ state: 'ok', n: 8, pending: 1 })
    expect(daysOf(r)['BCIN-6150']).toBeCloseTo(3 + 2 * H, 9)
    expect(reasonOf(r, 'BCIN-6150')).toBe('BCIN-6150 created 2026-10-05 → resolved 2026-10-08: 3.1 days (no PR found: Jira resolution date)')
    expect(reasonOf(r, 'BCIN-6160')).toBe('BCIN-6160 unresolved (In Progress) · by parent')
  })
})

describe('rework.by-fixer (26.12)', () => {
  it('golden BCIN-6386: MOSS 5, by hand with MOSS PR closed 1 (10865), each reason naming the PRs', () => {
    const r = run('rework.by-fixer', { filter: { feature: 'BCIN-6386' } })
    expect(r).toMatchObject({ metricId: 'rework.by-fixer', kind: 'count', state: 'ok', count: 6, pending: 0, release: '26.12' })
    expect(r.byClass).toEqual([
      { code: 'moss', label: 'MOSS', count: 5 }, { code: 'hand-moss-closed', label: 'by hand, MOSS PR closed', count: 1 },
      { code: 'hand-no-moss', label: 'by hand, no MOSS PR', count: 0 }, { code: 'both', label: 'both', count: 0 }, { code: 'no-pr', label: 'no PR found', count: 0 },
    ])
    const moss = r.units.filter((u) => u.detail?.fixer === 'moss').map((u) => u.row.facts.key)
    expect(moss).toEqual(['BCIN-10864', 'BCIN-10866', 'BCIN-10875', 'BCIN-10887', 'BCIN-10936'])
    expect(reasonOf(r, 'BCIN-10864')).toBe('MOSS · MOSS react-report-editor#1899 merged')
    expect(reasonOf(r, 'BCIN-10865')).toBe('by hand, MOSS PR closed · MOSS workstation-homescreen-admin#939 closed, kawang_mstr productstrings#17539 merged')
    expect(reasonOf(r, 'BCIN-10936')).toBe('MOSS · MOSS workstation-homescreen-admin#944 closed, MOSS productstrings#17589 merged')
  })

  it('the release: Done defects with no PR are "no PR found"; unresolved pending; other resolutions left out', () => {
    const r = run('rework.by-fixer')
    expect(r).toMatchObject({ count: 8, pending: 1 })
    expect(r.byClass.find((c) => c.code === 'no-pr').count).toBe(2)
    expect(reasonOf(r, 'BCIN-6150')).toBe('no PR found')
  })

  it('M3: a defect joined to two features (6170 made Done) is one fixer unit in the total', () => {
    const rows = ROWS.map((r) => (r.facts.key === 'BCIN-6170' ? { ...r, facts: { ...r.facts, resolution: 'Done' } } : r))
    const r = run('rework.by-fixer', {}, rows)
    expect(r).toMatchObject({ count: 9, k: 9, n: 9, pending: 1 })
    expect(r.byClass.find((c) => c.code === 'no-pr').count).toBe(3)
    const time = run('rework.time', {}, rows)
    expect(time).toMatchObject({ n: 9, pending: 1 })
  })

  it('without the delivery source it is an error, never a split', () => {
    expect(computeOne('rework.by-fixer', [], { receipts: [] })).toMatchObject({ state: 'error', byClass: null })
  })
})

describe('fixerClass (§5.1)', () => {
  const pr = (authorClass, state) => ({ authorClass, state, author: authorClass === 'moss' ? 'svs-moss_mstr' : 'dev', repo: 'o/r', number: 1, createdAt: '2026-11-17T00:00:00Z' })
  it('MOSS · by hand, MOSS PR closed · by hand, no MOSS PR · both · no PR found', () => {
    expect(fixerClass([pr('moss', 'merged'), pr('moss', 'closed')])).toBe('moss')
    expect(fixerClass([pr('moss', 'closed'), pr('person', 'merged')])).toBe('hand-moss-closed')
    expect(fixerClass([pr('person', 'merged'), pr('person', 'closed')])).toBe('hand-no-moss')
    expect(fixerClass([pr('moss', 'merged'), pr('person', 'merged')])).toBe('both')
    expect(fixerClass([pr('moss', 'closed'), pr('person', 'open')])).toBe('no-pr')
    expect(fixerClass([])).toBe('no-pr')
  })

  it('a MOSS PR still open beside a merged person\'s PR counts as MOSS PR not merged (by hand, MOSS PR closed)', () => {
    expect(fixerClass([pr('moss', 'open'), pr('person', 'merged')])).toBe('hand-moss-closed')
  })
})
