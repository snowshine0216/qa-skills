// Defect verify: each defect's latest verification time and verdict bucket, so the page can show "Last verified"
// and filter the defect table by date and by verdict chip in the browser. Pure.
import { describe, expect, it } from 'vitest'
import { defectVerify } from '../../lib/ui/defectVerify.mjs'
import { runStartOf } from '../../lib/ui/defectVerifyRunTime.mjs'
import { defectVerifyRows } from './defectVerifyFixtures.mjs'

const view = defectVerify(defectVerifyRows, { filter: {}, asOf: '2026-11-30' })
const defectOf = (key) => view.defects.find((d) => d.key === key)

describe('runStartOf', () => {
  it.each([
    ['20261125T0100Z-claude', '2026-11-25T01:00:00Z'],
    ['20261123T2359Z-codex', '2026-11-23T23:59:00Z'],
    ['pilot-20261126T0100Z', '2026-11-26T01:00:00Z'],
  ])('%s → %s', (id, iso) => expect(runStartOf(id)).toBe(iso))

  it('an id with no run stamp, or an impossible one, is null', () => {
    ;[null, undefined, 'r9', '20261340T0100Z-claude', '20261125T2500Z-claude'].forEach((id) => expect(runStartOf(id)).toBeNull())
  })
})

describe('defectVerify: latest verification and verdict bucket', () => {
  it('latestDate is the latest run day; latestAt its start time from the run id', () => {
    expect(defectOf('BCIN-1')).toMatchObject({ latestDate: '2026-11-25', latestAt: '2026-11-25T01:00:00Z' })
    expect(defectOf('BCIN-3')).toMatchObject({ latestDate: '2026-11-26', latestAt: '2026-11-26T01:00:00Z' })
  })

  it('verdictBucket is the verdict mix bucket of the defect', () => {
    expect(defectOf('BCIN-1').verdictBucket).toBe('FIXED')
    expect(defectOf('BCIN-2').verdictBucket).toBe('SKIPPED')
    expect(defectOf('BCIN-3').verdictBucket).toBe('other')
  })
})
