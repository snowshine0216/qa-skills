// /api/functions → defect-verify carries the Defect verify drilldown block (SPEC-verify-metrics verify-view).
// Pure: apiResponse over an in-memory ledger; the block equals defectVerify() over the same rows and page filter.
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { defectVerify } from '../../lib/ui/defectVerify.mjs'
import { receipt } from '../metrics/taskMetricFixtures.mjs'
import { defectVerifyRows } from './defectVerifyFixtures.mjs'

const AS_OF = '2026-11-30'
const ledger = { rows: defectVerifyRows, receipts: ['taskmetrics', 'verify', 'usage'].map((id) => receipt(id)) }
const functions = (query) => apiResponse('/api/functions', new URLSearchParams(query), ledger, AS_OF).body.functions
const dv = (query) => functions(query).find((f) => f.id === 'defect-verify')

describe('/api/functions defect-verify defectVerify block', () => {
  it('is defectVerify() over the ledger rows', () => {
    const block = dv('').defectVerify
    expect(block).toEqual(defectVerify(defectVerifyRows, { filter: {}, asOf: AS_OF }))
    expect(block.defects.map((d) => d.key)).toEqual(['BCIN-3', 'BCIN-1', 'BCIN-2', 'BCIN-4'])
    expect(block.batchOverhead.runs).toHaveLength(2)
  })

  it('follows the page filter', () => {
    expect(dv('from=2026-11-25').defectVerify.defects.map((d) => d.key)).toEqual(['BCIN-3', 'BCIN-1', 'BCIN-2'])
  })

  it('only the defect-verify function carries it', () => {
    expect(functions('').filter((f) => Object.hasOwn(f, 'defectVerify')).map((f) => f.id)).toEqual(['defect-verify'])
  })
})
