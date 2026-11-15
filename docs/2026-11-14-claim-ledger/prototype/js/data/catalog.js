// Fixed vocabularies for the SAMPLE ledger. Names match the real sources; outcomes are synthetic.
export const CUTOFF = '2026-10-01';
export const SNAPSHOT_DATE = '2026-11-14';

export const REFRESH = Object.freeze({
  asOf: '2026-11-14 18:30',
  timezone: 'Asia/Shanghai',
  schedule: 'twice daily, after each Grok review (12:00 and 18:30)',
});

export const VIEWS = Object.freeze([
  { view: 'LibraryHome', project: 'BCDA', weight: 5, dailyJobs: 37, passBase: 0.89,
    jobs: ['LibraryHome_FolderLevelSharing', 'LibraryHomePage_WDIO', 'LibraryHome_ListView'] },
  { view: 'CustomAppWebTest', project: 'BCIN', weight: 2, dailyJobs: 15, passBase: 0.84,
    jobs: ['LibraryWeb_CustomApp_PinPanel_Pipeline', 'LibraryWeb_CustomApp_CustomizedEmail_Pipeline', 'LibraryWeb_CustomApp_GranularControl_Pipeline'] },
  { view: 'SubscriptionWebTest', project: 'BCVE', weight: 1, dailyJobs: 7, passBase: 0.88,
    jobs: ['Snapshot_E2E', 'Snapshot_Report_And_InfoWindow'] },
  { view: 'ReportEditor', project: 'BCIN', weight: 4, dailyJobs: 35, passBase: 0.55,
    jobs: ['LibraryWeb_Report_Sort', 'LibraryWeb_Report_PageBy', 'LibraryWeb_Report_UndoRedo', 'LibraryWeb_Report_MDXReport'] },
]);

export const MODELS = Object.freeze([
  { model: 'grok bot (not recorded)', weight: 30, recorded: false },
  { model: 'claude-opus-5-5', weight: 8, recorded: true },
  { model: 'codex (code-engine)', weight: 6, recorded: true },
  { model: 'cursor (code-engine)', weight: 2, recorded: true },
  { model: 'unknown', weight: 54, recorded: false },
]);

export const RECORDED_MODELS = new Set(MODELS.filter((m) => m.recorded).map((m) => m.model));

export const TRIAGE = Object.freeze([
  ['Possible prod', 14], ['Script', 52], ['Image / baseline', 9], ['Env / infra', 15], ['Known issue', 7], ['Not assessed', 3],
]);

export const FALLBACK_REASONS = Object.freeze([
  ['Credentials missing', 9], ['Fixture missing', 7], ['Sandbox / browser launch', 5],
  ['Environment down', 4], ['Inconclusive', 3], ['Owner STOP', 3],
]);

export const NOT_ASSESSED = 'Not assessed by Review Bot';

export const FIX_STEPS = Object.freeze([
  'Handed to Fix Bot', 'Plan written', 'Plan approved', 'Implemented', 'Local 3/3 green', 'In an opened PR', 'Merged', 'Stays green',
]);
// Probability of moving from step i to step i + 1, for i = 0..5 (merge outcome handled separately).
export const FIX_STEP_RATES = Object.freeze([0.92, 0.81, 0.93, 0.82, 0.91, 0.84]);

export const RISKY_FLAGS = Object.freeze([
  ['Assertion loosened', 4], ['Timeout increased', 3], ['Baseline changed', 2], ['Test skipped', 1], ['Product code touched', 1],
]);

export const VERIFY_PROJECTS = Object.freeze([
  ['BCIN', 40], ['BCDA', 20], ['BCVE', 12], ['BCED', 10], ['BCFR', 8], ['BCWS', 5], ['BCMB', 5],
]);

export const BLOCK_REASONS = Object.freeze([
  ['Environment not available', 4], ['Credentials missing', 2], ['Fix build not deployed', 2], ['Repro info missing', 1],
]);

export const COVERAGE = Object.freeze([
  { source: 'Review Bot daily summary JSON', found: '14 of 32 days', note: '10 schema variants → one normalizer each' },
  { source: 'Hand reports (HAND-REPORT / REPORT)', found: '32 reports', note: 'verdict tables parse cleanly' },
  { source: 'qa-wdio-fix-jobs run folders', found: '93 runs', note: '58 joined to a TC outcome' },
  { source: 'Jira (AI labels, any project, date ≥ cutoff)', found: 'read-only query', note: 'not run in the prototype' },
  { source: 'GitHub PRs (Test Automation label)', found: 'read-only query', note: 'not run in the prototype' },
  { source: 'Model recorded per run', found: 'see Models', note: 'Stage 2 adds a receipt to every run' },
]);
