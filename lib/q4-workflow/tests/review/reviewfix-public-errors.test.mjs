import { expect, test } from 'vitest'
import { readReviewedEvidence } from '../../review/workflow.mjs'
import { reviewFailure } from '../../review/failure.mjs'
import { runCli as weekly } from '../../../../skills/weekly-alignment/scripts/lib/cli/workflow.mjs'
import { runCli as monthly } from '../../../../skills/monthly-scorecard/scripts/lib/cli/workflow.mjs'

const sentinel = 'SYNTHETIC-CREDENTIAL-SENTINEL'
const messages = ['Authorization: Bearer ', 'unrecognised dependency ', 'INVALID_', 'STALE_REVISION ',
  'UNSAFE_CONTENT ', 'SOURCE_CONFLICT ', 'INVALID_CONTRACT\nheader: '].map(prefix => prefix + sentinel)

test.each(messages)('public review and report errors contain dependency prose: %s', async message => {
  const error = Object.assign(new Error(message), { path: sentinel, headers: { authorization: sentinel } })
  error.stack = sentinel
  const store = { read: async () => { throw error } }
  const responses = [await readReviewedEvidence('work-case', { store }),
    await weekly(['read', '--id', 'weekly-case'], { store, artifactRoot: '/unused' }),
    await monthly(['read', '--id', 'monthly-case'], { store, artifactRoot: '/unused' })]
  for (const response of responses) {
    expect(response).toMatchObject({ exitCode: 3, error: 'EXECUTION_OR_STORE_FAILURE',
      save: { status: 'not-saved', verified: false } })
    expect(JSON.stringify(response)).not.toContain(sentinel)
  }
})

test.each(['STALE_REVISION', 'STALE_REVIEW', 'STALE_EVIDENCE', 'STORE_BUSY'])('%s retains reconciliation', code => {
  expect(reviewFailure(new Error(code))).toMatchObject({ exitCode: 1, error: code,
    status: 'reconciliation-required', save: { status: 'not-saved', verified: false },
    nextAction: 'Reread current result and evidence; explicitly reconcile before retrying' })
})

test.each([['INVALID_CONTRACT', 1], ['INVALID_AS_OF_ORDER', 1], ['INVALID_MONTHLY_FACTS', 1],
  ['UNSAFE_SYMLINK', 1], ['UNSUPPORTED_SCHEMA', 1], ['RELATED_WORK_REQUIRED', 1], ['RECORD_NOT_FOUND', 1],
  ['SOURCE_CONFLICT', 1], ['MISSING_DEPENDENCY', 2], ['READBACK_FAILURE', 3], ['ARTIFACT_CONFLICT', 3]])(
  '%s retains exact declared code and exit %s', (code, exitCode) => {
    const error = Object.assign(new Error(code), { stack: sentinel, path: sentinel, headers: { token: sentinel } })
    const response = reviewFailure(error)
    expect(response).toMatchObject({ error: code, exitCode, status: 'rejected' })
    expect(JSON.stringify(response)).not.toContain(sentinel)
  })
