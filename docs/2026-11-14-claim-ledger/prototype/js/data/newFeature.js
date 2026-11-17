// New feature test: SAMPLE data. Includes new-feature automation (qa-wdio-author), which the
// QA-Automation-Author Bot also runs; its orchestrator sessions count for the function (owner 2026-11-16).
const rate = (id, label, k, n, extra = {}) => ({ id, label, kind: 'rate', k, n, pending: 0, state: 'ok', ...extra });

export const newFeature = {
  id: 'newfeature',
  name: 'New feature test',
  blurb: 'Testing new features: test plan, test run, new-feature automation (qa-wdio-author) and escaped issues.',
  headline: ['plan.coverage.recall', 'run.detection.precision', 'author.merged'],
  sections: [
    {
      title: 'Test plan',
      who: 'qa-test-plan',
      metrics: [
        rate('plan.approved', 'Plans that reached approval', 8, 8, { pending: 2 }),
        rate('plan.coverage.recall', 'Expected scenarios the AI generated', 172, 199),
        rate('plan.coverage.precision', 'Generated scenarios that were kept', 172, 181),
      ],
    },
    {
      title: 'Test run',
      who: 'qa-test-run',
      metrics: [
        rate('run.detection.precision', 'Reported fails that were real', 3, 4, { pending: 9 }),
        rate('run.detection.recall', 'Expected defects the run found (observed)', 3, 5, { state: 'partial', reason: '30-day window still open', note: 'Upper bound.' }),
        rate('defect.precision', 'Defects filed from test runs that were real', 1, 1),
        rate('defect.discovery-coverage', 'Defects on your features that AI found', 13, 47),
      ],
    },
    {
      title: 'New feature automation',
      who: 'qa-wdio-author (also run by the QA-Automation-Author Bot)',
      metrics: [
        rate('author.merged', 'Authoring PRs merged', 5, 8, { pending: 1 }),
        rate('author.first-ci-green', 'Merged PRs green on first CI run', 4, 5),
        rate('author.contract-coverage', 'Approved contract TCs automated in the merged PR', 31, 52, { note: 'Contract = the TCs approved for automation (automate: yes) before qa-wdio-author runs. Hit = a spec for that TC is in the merged PR.' }),
      ],
    },
    {
      title: 'Escaped issues',
      who: 'Features through plan or run',
      metrics: [rate('escape.rate', 'Defects that escaped to customers', 0, 63, { guard: true })],
    },
  ],
  skills: [
    { key: 'plan', skill: 'qa-test-plan', runtime: 'Claude Code', models: ['claude-opus-5-5'], sessions: 8, coverage: [8, 8], usd: 34.8, perSuccess: 4.35, perSuccessUnit: 'approved plan', perRun: 4.35, tokensPerSuccess: 3100000, activePerRunMs: 2700000, activePerSuccessMs: 2700000 },
    { key: 'run', skill: 'qa-test-run', runtime: 'Claude Code', models: ['claude-opus-5-5'], sessions: 3, coverage: [3, 3], usd: 58.2, perSuccess: 19.4, perSuccessUnit: 'confirmed finding', perRun: 19.4, tokensPerSuccess: 9800000, activePerRunMs: 8100000, activePerSuccessMs: 8100000 },
    { key: 'author', skill: 'qa-wdio-author', runtime: 'Claude Code · Codex · Cursor', models: ['claude-opus-5-5', 'gpt-6-luna'], sessions: 9, coverage: [5, 9], usd: 27.6, perSuccess: 5.52, perSuccessUnit: 'merged PR', perRun: 3.94, tokensPerSuccess: 2400000, activePerRunMs: 2300000, activePerSuccessMs: 3200000, state: 'partial', reason: 'COST_COVERAGE 5/9: 2 Codex tokens only, 2 Cursor not covered' },
  ],
  totals: { usd: 134.7, activeMs: 49100000, coverage: [18, 22], sharedFunction: { sessions: 2, usd: 14.1, note: 'orchestrator sessions that ran qa-test-run and qa-wdio-author: counted for this function, not for either skill' } },
  turnaround: [
    { id: 'turnaround.author-merge', label: 'Author run → PR merged', median: 1.5, p75: 3.0, n: 5, unit: 'd' },
    { id: 'turnaround.plan-approve', label: 'Plan started → approved', state: 'unavailable', reason: 'No approval date is recorded (deferred unless task 1 finds one)' },
  ],
  breakdown: 'feature',
  featureColumns: [
    ['planRecall', 'Plan recall', 'rate'],
    ['runPrecision', 'Run precision', 'rate'],
    ['authorMerged', 'Author merged', 'rate'],
    ['contract', 'Contract cov.', 'rate'],
    ['escapes', 'Escapes', 'num'],
  ],
  features: [
    { key: 'BCIN-1140', planRecall: [61, 66], runPrecision: [2, 2], authorMerged: [2, 3], contract: [14, 20], escapes: 0, usd: 52.1, activeMs: 17800000, models: ['claude-opus-5-5', 'gpt-6-luna'] },
    { key: 'BCIN-9416', planRecall: [24, 28], runPrecision: [1, 2], authorMerged: [1, 2], contract: [0, 13], escapes: 0, usd: 38.4, activeMs: 14200000, models: ['claude-opus-5-5'] },
    { key: 'BCIN-10482', planRecall: [15, 16], runPrecision: [0, 0], authorMerged: [1, 1], contract: [9, 10], escapes: 0, usd: 21.7, activeMs: 8300000, models: ['claude-opus-5-5'] },
    { key: 'BCED-7586', planRecall: [0, 0], runPrecision: [0, 0], authorMerged: [1, 2], contract: [8, 9], escapes: 0, usd: 8.4, activeMs: 3100000, models: ['claude-opus-5-5'] },
  ],
  noFeature: null,
};
