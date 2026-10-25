import { expect, test } from 'vitest'
import { operationFailure } from '../../lib/core/failure.mjs'

test.each(['DAILY_CANDIDATE_CONFLICT', 'DAILY_BATCH_RECOVERY_CONFLICT'])(
  '%s exposes a typed preservation conflict without claiming earlier writes were absent', code => {
    const result = operationFailure(new Error(code))
    expect(result).toMatchObject({ apiVersion: 'qa-progress/v1', exitCode: 3, error: code, save: { status: 'unknown' } })
    expect(result.save.action).toContain('Preserve this run')
    expect(result.save.action).toContain('newer facts and answers')
    expect(result.save.action).toContain('ledger/status.json')
    expect(result.save.action).toContain('report the conflict')
    expect(result.save.action).toContain('current T with a new runId')
    expect(result.save.action).toContain('never force the historical snapshot or loop retries')
  },
)
test('unknown errors remain sanitized and retain the ordinary status/retry guidance', () => {
  expect(operationFailure(new Error('private transport failure: synthetic-only'))).toEqual({
    apiVersion: 'qa-progress/v1', exitCode: 3, error: 'EXECUTION_OR_STORE_FAILURE',
    save: { status: 'unknown', action: 'Run status to see what was saved before retrying.' },
  })
})
