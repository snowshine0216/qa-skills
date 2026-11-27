// priorApprovalsOf: the folder's earlier approvals, read back from its own wdio_fix_run records, because
// work/fix_plan.json holds only the current approval (SPEC-fixjobs-metrics, T30 finding a).
import { describe, expect, it } from 'vitest'
import { priorApprovalsOf } from '../../lib/metrics/priorApprovals.mjs'
import { DIGEST_1, DIGEST_2, FOLDER, T } from './fixtures.mjs'

const read = (record, errors = []) => ({ path: `/x/metrics/${record?.task_id ?? 'bad'}.json`, record, errors })
const fixRecord = (digest, approvedAt, over = {}) => ({
  skill: 'qa-wdio-fix-jobs', task_type: 'wdio_fix_run', run_id: FOLDER, task_id: `wdio_fix:${FOLDER}:${digest ? digest.slice(7, 15) : 'draft'}`,
  context: { plan_digest: digest, approved_at: approvedAt }, ...over,
})

describe('priorApprovalsOf', () => {
  it('returns the digest and approval time of every approved round record of the folder', () => {
    const reads = [read(fixRecord(null, null)), read(fixRecord(DIGEST_1, T('10:00:00'))), read(fixRecord(DIGEST_2, T('11:00:00')))]
    expect(priorApprovalsOf({ reads, folder: FOLDER })).toEqual([
      { digest: DIGEST_1, approvedAt: T('10:00:00') }, { digest: DIGEST_2, approvedAt: T('11:00:00') },
    ])
  })

  it('ignores other skills, other task types, other folders and unparseable files', () => {
    const reads = [
      read(fixRecord(DIGEST_1, T('10:00:00'), { skill: 'qa-test-run' })),
      read(fixRecord(DIGEST_1, T('10:00:00'), { task_type: 'script_fix' })),
      read(fixRecord(DIGEST_1, T('10:00:00'), { run_id: 'Other_WDIO' })),
      read(null, ['(file): not valid JSON']),
      read(fixRecord(DIGEST_1, 7)),
    ]
    expect(priorApprovalsOf({ reads, folder: FOLDER })).toEqual([])
  })

  it('keeps an approval from a record that fails validation today (the facts are still the folder\'s)', () => {
    const reads = [read(fixRecord(DIGEST_1, T('10:00:00')), ['evidence[0]: does not exist in the run folder'])]
    expect(priorApprovalsOf({ reads, folder: FOLDER })).toEqual([{ digest: DIGEST_1, approvedAt: T('10:00:00') }])
  })
})
