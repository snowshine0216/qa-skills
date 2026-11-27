// The wdio_author_run record facts from the run's own files (SPEC-author-metrics "Record") — PURE.
// task: task.json (runState.mjs defaultTask: feature, pr_url, ci_job, plan_feedback_round); run: run.json
// (defaultRun: feature, finalized_at, set by driveFinalize); ciTrigger: ci_trigger.json (persistTrigger.mjs:
// { queueUrl, job, buildNumber? }). A missing file is null and its facts stay null (unknown, never 0).
const JIRA_KEY = /^[A-Z][A-Z0-9]+-\d+$/
const PR_NUMBER = /\/pull\/(\d+)(?:[/?#]|$)/

const textOrNull = (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)

/** A GitHub PR URL → its number, or null. */
export const prNumberOf = (url) => {
  const match = typeof url === 'string' ? PR_NUMBER.exec(url) : null
  return match ? Number(match[1]) : null
}

// task.json present: a run with no feedback has 0 rounds; absent: unknown.
const feedbackRoundsOf = (task) => {
  if (!task) return null
  return Number.isInteger(task.plan_feedback_round) ? task.plan_feedback_round : 0
}

// The CI build identity: the trigger's job and build number, once Jenkins assigned one.
const buildIdOf = (trigger) => {
  const job = textOrNull(trigger?.job)
  return job && Number.isInteger(trigger?.buildNumber) ? `${job}#${trigger.buildNumber}` : null
}

/** { task, run, ciTrigger } (parsed JSON or null) → the facts buildAuthorRunRecord takes. */
export const authorFactsOf = ({ task = null, run = null, ciTrigger = null } = {}) => {
  const feature = textOrNull(run?.feature) ?? textOrNull(task?.feature)
  return {
    feature,
    jiraKey: feature && JIRA_KEY.test(feature) ? feature : null,
    finalizedAt: textOrNull(run?.finalized_at),
    prNumber: prNumberOf(task?.pr_url),
    ciJob: textOrNull(task?.ci_job),
    planFeedbackRounds: feedbackRoundsOf(task),
    buildId: buildIdOf(ciTrigger),
  }
}
