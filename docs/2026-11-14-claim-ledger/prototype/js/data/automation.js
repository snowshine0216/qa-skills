// Automation review: SAMPLE data shaped like the real ledger (counts echo 2026-11-16).
// Cost and time are invented to show the layout; real cost starts with the first settled runs.
const rate = (id, label, k, n, extra = {}) => ({ id, label, kind: 'rate', k, n, pending: 0, state: 'ok', ...extra });

export const automation = {
  id: 'automation',
  name: 'Automation review',
  blurb: 'Daily automation pipeline: Review Bot triage, Test Bot hand repro, script fixes and defect filing. Joined on TC id.',
  headline: ['review.prod-precision', 'hand.conclusive', 'fixdirect.success'],
  sections: [
    {
      title: 'Product issue classification',
      who: 'Grok Review Bot',
      metrics: [
        rate('review.coverage', 'Failed TCs triaged', 985, 995, { state: 'partial', reason: 'SOURCE_PARTIAL: summary JSON' }),
        rate('review.prod-precision', 'Possible-prod calls that were product', 64, 149, { pending: 8 }),
        rate('review.prod-recall-observed', 'Product issues called prod first (observed)', 8, 12, { note: 'Upper bound: only misses that surfaced later.' }),
        rate('misclassified', 'Product issues first called script / env', 4, 12, { guard: true }),
        rate('review.unchecked-prod', 'Possible-prod calls not followed up (2+ days)', 8, 57, { guard: true }),
        rate('fallback', 'Failed TCs the pipeline gave up on', 24, 897, { guard: true }),
      ],
    },
    {
      title: 'Product issue confirmation',
      who: 'Grok Test Bot (hand repro)',
      metrics: [
        rate('hand.conclusive', 'Hand repros that reached a verdict', 49, 63),
        rate('hand.product-precision', 'Product verdicts Jira agreed with', 9, 11, { pending: 3 }),
        rate('hand.product-recall-observed', 'Product issues the hand repro caught (observed)', 6, 7, { note: 'Upper bound.' }),
      ],
    },
    {
      title: 'Automation script fixing',
      who: 'Grok Fix Bot · qa-wdio-fix-jobs',
      metrics: [
        rate('fix.success', 'Grok Fix Bot: handed TCs fixed', 7, 38, { pending: 6 }),
        rate('fix.precision', 'Grok Fix Bot: merged fixes that held', 7, 20),
        rate('fixdirect.success', 'qa-wdio-fix-jobs: TCs fixed', 19, 61, { pending: 34 }),
        rate('fixdirect.precision', 'qa-wdio-fix-jobs: merged fixes that held', 19, 27),
        rate('fix.false-fix', 'Merged fixes that re-failed in 14 days', 13, 47, { guard: true }),
        rate('fix.unauthorized', 'Fix PRs with an unapproved risky change', 3, 41, { guard: true }),
      ],
    },
    {
      title: 'Defect filing',
      who: 'Pipeline Jira filing · linked by the TC named in the ticket',
      metrics: [
        rate('defect.precision', 'Pipeline-filed defects confirmed real', 4, 5, {
          pending: 1,
          note: 'Real = a merged fix PR naming the key, or an AI verify pass. Duplicate / Not Reproducible = not real. Anything else goes to Needs your input. A defect is pipeline-filed when its ticket names a pipeline TC.',
        }),
        { id: 'defect.count', label: 'AI-claimed defects, all workflows', kind: 'count', count: 28, state: 'partial', reason: '21 tickets not linked to a TC yet (list below)', split: [['pipeline', 6], ['qa-test-run', 1], ['not linked', 21]] },
      ],
      list: 'untagged',
    },
  ],
  skills: [
    { key: 'review', skill: 'grok-review-bot', runtime: 'Grok', models: ['grok-4.6'], sessions: 12, coverage: [10, 12], usd: 41.2, perSuccess: 0.05, perSuccessUnit: 'TC triaged', perRun: 3.43, tokensPerSuccess: 18400, activePerRunMs: 950000, activePerSuccessMs: 14000 },
    { key: 'hand', skill: 'grok-test-bot', runtime: 'Grok', models: ['grok-4.6'], sessions: 9, coverage: [9, 9], usd: 18.4, perSuccess: 0.38, perSuccessUnit: 'verdict', perRun: 2.04, tokensPerSuccess: 52000, activePerRunMs: 1320000, activePerSuccessMs: 242000 },
    { key: 'fix', skill: 'grok-fix-bot', runtime: 'Grok', models: ['grok-4.6'], sessions: 7, coverage: [6, 7], usd: 22.1, perSuccess: 3.16, perSuccessUnit: 'fix', perRun: 3.16, tokensPerSuccess: 410000, activePerRunMs: 2100000, activePerSuccessMs: 2100000 },
    { key: 'fixdirect', skill: 'qa-wdio-fix-jobs', runtime: 'Claude Code', models: ['claude-opus-5-5', 'claude-sonnet-5'], sessions: 14, coverage: [11, 14], usd: 96.4, perSuccess: 5.07, perSuccessUnit: 'fix', perRun: 6.89, tokensPerSuccess: 2900000, activePerRunMs: 3480000, activePerSuccessMs: 4900000, state: 'partial', reason: 'COST_COVERAGE 11/14' },
  ],
  totals: { usd: 178.1, activeMs: 51600000, coverage: [36, 42], sharedFunction: { sessions: 0, usd: 0 } },
  turnaround: [
    { id: 'turnaround.hand-verdict', label: 'Review day → hand verdict', median: 1.0, p75: 2.0, n: 63, unit: 'd' },
    { id: 'turnaround.fix-merge:fix', label: 'Grok fix: first attempt → PR merged', median: 2.5, p75: 4.0, n: 20, unit: 'd' },
    { id: 'turnaround.fix-merge:fixdirect', label: 'qa-wdio-fix-jobs: first attempt → PR merged', median: 0.8, p75: 1.5, n: 27, unit: 'd' },
  ],
  breakdown: 'pipeline',
};
