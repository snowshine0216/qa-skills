// Skills with cost columns (SPEC-stage-2-receipts §5.1) and the success metric each one reuses.
// A cost metric id is `<metric>:<skill key>`, e.g. `cost.per-success:fixdirect`. The skill key is
// the success metric's family prefix. `runSkill` is the skill name a session stamp carries
// (facts.runs[].skill); Grok bots use `grok-<bot>-bot`. Pure data.

// The day the session stamps shipped. Runs before it have no receipts and are never in n.
export const RECEIPTS_SINCE = '2026-11-16'

export const COST_SKILLS = Object.freeze([
  { key: 'fix', runSkill: 'grok-fix-bot', label: 'Grok Fix Bot', success: 'fix.success' },
  { key: 'fixdirect', runSkill: 'qa-wdio-fix-jobs', label: 'qa-wdio-fix-jobs (direct)', success: 'fixdirect.success' },
  { key: 'plan', runSkill: 'qa-test-plan', label: 'qa-test-plan', success: 'plan.approved' },
  { key: 'author', runSkill: 'qa-wdio-author', label: 'qa-wdio-author', success: 'author.merged' },
  { key: 'run', runSkill: 'qa-test-run', label: 'qa-test-run', success: 'run.detection.precision' }, // hit = confirmed finding
  { key: 'review', runSkill: 'grok-review-bot', label: 'Grok Review Bot', success: 'review.coverage' },
  { key: 'hand', runSkill: 'grok-test-bot', label: 'Grok Test Bot', success: 'hand.conclusive' },
  // RTT verify (SPEC-unit-details §2.3): a strategy-test session stamps an rtt-verify run per
  // defect (strategy-test/interaction-skills/rtt-verify-receipt.md); it pays for that verify row.
  { key: 'verify', runSkill: 'rtt-verify', label: 'RTT verify (strategy-test)', success: 'verify.decided' },
  // automation-review (SPEC-scorecard-areview §4, T21): its run folders' receipts/ stamps, one skill
  // per stage; the hand session pays for the rows its hand check decided (settle/usage.mjs).
  { key: 'areview', runSkill: 'automation-review', label: 'automation-review', success: 'areview.coverage' },
  { key: 'areviewhand', runSkill: 'automation-review-hand', label: 'automation-review hand check', success: 'areviewhand.conclusive' },
].map(Object.freeze))

// metric → { title suffix, kind, better }. cost.coverage is a k/n rate; the rest are ratios of sums.
export const COST_METRICS = Object.freeze({
  'cost.coverage': { title: 'runs with reported cost', kind: 'rate', better: 'higher' },
  'cost.per-success': { title: 'USD per success', kind: 'ratio', better: 'lower' },
  'tokens.per-success': { title: 'tokens per success', kind: 'ratio', better: 'lower' },
  'cost.per-run': { title: 'USD per run', kind: 'ratio', better: 'lower' },
  // Reported AI active time (SPEC-by-function §4), same sessions as cost.
  'time.active-per-success': { title: 'active time per success', kind: 'ratio', better: 'lower' },
  'time.active-per-run': { title: 'active time per run', kind: 'ratio', better: 'lower' },
})

export const costMetricId = (metric, skillKey) => `${metric}:${skillKey}`

// Fewer units than this are shown but marked too few (models, turnaround).
export const TOO_FEW_UNITS = 5
