// The qa-task-metrics/v1 records of one automation-review run (SPEC D3/D4). Pure builders: the I/O edge
// (writeIo.mjs) reads the run, filters `evidence` to files that exist and merges with an earlier record.
//   common  { run, round: { pipeline, version, roundId }, harnessVersion }
// Never carries a secret: ids, class names, counts, run-relative paths and the case's job / view / build only.
import { skeleton, valueOf } from './common.mjs'

const TC_NAME_MAX = 200
// The case's resolved test title (console or Spectre), whitespace collapsed; undefined when unresolved (flat() drops it).
const tcNameOf = (kase) => {
  const title = valueOf(kase.title)
  return typeof title === 'string' && title.trim() ? title.replace(/\s+/g, ' ').trim().slice(0, TC_NAME_MAX) : undefined
}

const contextOfCase = (common, kase) => ({
  pipeline: common.round.pipeline, view: kase.view ?? kase.source, job: kase.job, build: kase.build?.number, tc_id: kase.tcId, tc_name: tcNameOf(kase),
  parent_build: common.parentBuild, case_key: kase.caseKey,
})

/** failure_triage: one per reviewed case. `attempts` from triage.mjs; `minutes` the person-minutes on this call. */
export const failureTriageRecord = ({ common, kase, attempts, evidence, minutes = 0, now }) => skeleton({
  common, taskId: kase.caseKey, taskType: 'failure_triage', verdict: kase.decision.class, evidence, attempts, minutes, now,
  context: contextOfCase(common, kase),
})

const countsOf = (cases) => ({
  cases: cases.length, rule_decided: cases.filter((c) => String(c.decision?.decidedBy).startsWith('rule:')).length,
  llm_decided: cases.filter((c) => String(c.decision?.decidedBy).startsWith('llm:')).length,
})

const jobResults = (common) => {
  const round = common.run.round
  const reviewed = (round?.reviewed ?? []).length
  const pending = (round?.pending ?? []).length
  return { jobs_failed: reviewed, jobs_pending: pending }
}

/** review_run: one per run; agent_verdict null; the orchestrator, synth and unmatched cost; the hand stage as its own attempt. */
export const reviewRunRecord = ({ common, cases, attempts, evidence, now }) => skeleton({
  common, taskId: `review_run:${common.round.roundId}`, taskType: 'review_run', verdict: null, evidence, attempts, now,
  context: { pipeline: common.round.pipeline, round_id: common.round.roundId, ...countsOf(cases), ...jobResults(common), parent_build: common.parentBuild },
})

/** script_fix: one per fix; agent_verdict draft-pr, proposal-only or failed. */
export const scriptFixRecord = ({ common, kase, status, attempts, evidence, now }) => skeleton({
  common, taskId: `script_fix:${kase.caseKey}`, taskType: 'script_fix', verdict: status, evidence, attempts, now,
  context: contextOfCase(common, kase),
})

export const libraryVersionOf = (kase) => valueOf(kase.server?.libraryVersion)
