import { expect, test } from 'vitest'
import { assertConfirmRequest } from '../../lib/operations/requests.mjs'

// T13-02 review N2: the batchId contract itself (`<UTC+8 YYYY-MM-DD>-<seq>`, seq from 1, no leading zero), checked
// before any store read; through the CLI an ill-formed id and an unknown one both end as INVALID_REQUEST.
const request = batchId => ({ now: '2026-10-21T19:00:00+08:00', actor: 'qa-progress-reporter', reviewer: 'synthetic-reviewer',
  sourceRef: 'chat:synthetic-reporter/message-1', answers: [{ batchId, itemNo: 'P1', values: {} }] })

test('T13-02 a well-formed batchId passes the request contract', () => {
  for (const batchId of ['2026-10-21-1', '2026-10-21-10']) expect(() => assertConfirmRequest(request(batchId)), batchId).not.toThrow()
})

test('T13-02 an ill-formed batchId is INVALID_REQUEST before any read', () => {
  for (const batchId of ['2026-10-21-01', '2026-10-21-0', '2026-10-21', 'qp-batch-2026-10-21-1', '2026-10-21-1 ', 'bad/../1']) {
    expect(() => assertConfirmRequest(request(batchId)), batchId).toThrow('INVALID_REQUEST')
  }
})

test('T13-11 D values check shape only, leaving vocabulary refusals to individual items', () => {
  const withValues = values => ({ ...request('2026-10-21-1'), answers: [{ batchId: '2026-10-21-1', itemNo: 'D1', values }] })
  for (const values of [{}, { labels: [] }, { labels: ['AI-Discovered', 'unknown', 'discovered'] }]) {
    expect(() => assertConfirmRequest(withValues(values))).not.toThrow()
  }
  for (const values of [{ labels: 'discovered' }, { labels: [1] }, { aiClose: true }, { kind: 'other' }]) {
    expect(() => assertConfirmRequest(withValues(values))).toThrow('INVALID_REQUEST')
  }
})
