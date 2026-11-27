// The folder's earlier plan approvals, read back from its own wdio_fix_run records (SPEC-fixjobs-metrics) — PURE.
// work/fix_plan.json holds only the current approval, so every earlier digest survives only in the
// context.plan_digest / context.approved_at of the record its round already wrote. A record that fails
// validation today (e.g. a removed evidence file) still names a real approval, so its errors are ignored.
import { SKILL, TASK_TYPE } from './record.mjs'

const isText = (v) => typeof v === 'string' && v !== ''

const approvalOf = (folder) => ({ record }) => {
  if (record?.skill !== SKILL || record.task_type !== TASK_TYPE || record.run_id !== folder) return []
  const { plan_digest: digest, approved_at: approvedAt } = record.context ?? {}
  return isText(digest) && isText(approvedAt) ? [{ digest, approvedAt }] : []
}

/** reads (lib/task-metrics readTaskMetrics), folder → [{ digest, approvedAt }] for buildWdioFixRecords' priorApprovals. */
export const priorApprovalsOf = ({ reads, folder }) => (Array.isArray(reads) ? reads : []).flatMap(approvalOf(folder))
