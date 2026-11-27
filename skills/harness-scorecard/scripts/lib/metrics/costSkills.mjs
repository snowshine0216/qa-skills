// Skills with cost columns (SPEC-stage-2-receipts §5.1) and the success metric each one reuses.
// A cost metric id is `<metric>:<skill key>`, e.g. `cost.per-success:fixdirect`. `origin`, when set,
// keeps only the success units of that origin's rows (fix.success covers two origins). `runSkill` is
// the skill name a session stamp carries (facts.runs[].skill). The Grok bots' keys (fix, review, hand) are removed (SPEC-verify-areview-cost
// §4.2, D6): automation-review's areview / areviewhand replace them. Pure data.

// The day the session stamps shipped. Runs before it have no receipts and are never in n.
export const RECEIPTS_SINCE = '2026-11-16'

export const COST_SKILLS = Object.freeze([
  // Automation fix (SPEC-verify-areview-cost §4.3, §4.4): both read fix.success restricted to their
  // origin's rows. A qa-wdio-fix-jobs stamp in an automation-review fix folder is that fix's run
  // (readers/usage/stamps.mjs runSkillOf), so it pays for fixareview, never fixdirect.
  { key: 'fixareview', runSkill: 'automation-review-fix', label: 'automation-review fix', success: 'fix.success', origin: 'areview' },
  { key: 'fixdirect', runSkill: 'qa-wdio-fix-jobs', label: 'qa-wdio-fix-jobs (direct)', success: 'fix.success', origin: 'direct' },
  { key: 'plan', runSkill: 'qa-test-plan', label: 'qa-test-plan', success: 'plan.approved' },
  { key: 'author', runSkill: 'qa-wdio-author', label: 'qa-wdio-author', success: 'author.merged' },
  { key: 'run', runSkill: 'qa-test-run', label: 'qa-test-run', success: 'run.detection.precision' }, // hit = confirmed finding
  // Defect verify (SPEC-unit-details §2.3): a strategy-test session stamps a defect-verify run per
  // defect (output/defect-verify/<KEY>/<run>/receipts/); it pays for that verify row.
  { key: 'verify', runSkill: 'defect-verify', label: 'Defect verify (strategy-test)', success: 'verify.decided' },
  // automation-review (SPEC-scorecard-areview §4, T21): its run folders' receipts/ stamps, one skill
  // per stage; the hand session pays for the rows its hand check decided (settle/usage.mjs).
  { key: 'areview', runSkill: 'automation-review', label: 'automation-review', success: 'areview.coverage' },
  { key: 'areviewhand', runSkill: 'automation-review-hand', label: 'automation-review hand check', success: 'areviewhand.conclusive' },
  // The file stage (SPEC-verify-areview-cost §4.4) has no success metric yet: success null keeps its
  // per-run cost and time; the per-success ids and coverage read NO_SUCCESS_METRIC (cost.mjs).
  { key: 'areviewfile', runSkill: 'automation-review-file', label: 'automation-review file', success: null },
].map(Object.freeze))

// metric → { title suffix, kind, better }. cost.coverage is a k/n rate; the rest are ratios of sums.
export const COST_METRICS = Object.freeze({
  'cost.coverage': { title: 'runs with reported cost', kind: 'rate', better: 'higher' },
  'cost.per-success': { title: 'USD per success', kind: 'ratio', better: 'lower' },
  'tokens.per-success': { title: 'tokens per success', kind: 'ratio', better: 'lower' },
  'cost.per-run': { title: 'USD per run', kind: 'ratio', better: 'lower' },
  // AI time (SPEC-by-function §4; T43B: the records' step ai_seconds, with the elapsed wall time as wallMs), same records as cost.
  'time.active-per-success': { title: 'active time per success', kind: 'ratio', better: 'lower' },
  'time.active-per-run': { title: 'active time per run', kind: 'ratio', better: 'lower' },
})

export const costMetricId = (metric, skillKey) => `${metric}:${skillKey}`

// Fewer units than this are shown but marked too few (models, turnaround).
export const TOO_FEW_UNITS = 5
