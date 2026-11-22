// What each function tab shows (SPEC-by-function §1-2): sections, plain-English labels, notes. Pure data.
// The metric ids per function come from the server (/api/functions); this file only words them.

export const TABS = Object.freeze([
  { id: 'overview', name: 'Overview' },
  { id: 'automation-review', name: 'Automation review' },
  { id: 'automation-fix', name: 'Automation fix' },
  { id: 'rtt-verify', name: 'RTT verify' },
  { id: 'new-feature-test', name: 'New feature test' },
]);

export const INTRO = Object.freeze({
  'automation-review': 'Daily automation pipeline reviewed by automation-review: triage of the failed TCs, hand checks and defect filing. Joined on TC id.',
  'automation-fix': 'Fixes of failing automation scripts, from automation-review fix folders and direct qa-wdio-fix-jobs runs: does a fix get merged and stay green?',
  'rtt-verify': 'Verification of resolved defects: does an AI pass hold, and how often does the verifier fall back to a person?',
  'new-feature-test': 'New-feature testing: test plan coverage, test run detection, automation authored by qa-wdio-author, and escapes.',
});

export const SECTIONS = Object.freeze({
  'automation-review': [
    { title: 'Product issue classification', who: 'automation-review (local review of the Jenkins runs)', ids: ['areview.coverage', 'areview.prod-precision', 'areview.prod-recall-observed', 'areview.misclassified', 'areview.unchecked-prod', 'areview.fallback', 'areview.script-precision', 'areview.image-precision', 'areview.field-completeness', 'areview.rule-share'] },
    { title: 'Product issue confirmation', who: 'automation-review hand check (local hand repro)', ids: ['areviewhand.conclusive', 'areviewhand.product-precision', 'areviewhand.product-recall-observed', 'areviewhand.blocked-by-scope'] },
    { title: 'Defect filing', who: 'AI defects on the pipeline · placed by a pipeline TC, the TC named in the ticket, or Jira Regression = Yes', ids: ['defect.precision', 'defect.count'], lists: ['regression', 'untagged'] },
  ],
  'automation-fix': [
    { title: 'Fixes', who: 'automation-review fix folders and direct qa-wdio-fix-jobs runs · settled by the PR and 14 days of daily runs', ids: ['fix.success', 'fix.precision', 'fix.false-fix', 'fix.unauthorized'], lists: ['fixes'] },
  ],
  'rtt-verify': [
    { title: 'Verify', who: 'strategy-test sessions verifying resolved defects (output/defect-verify)', ids: ['verify.precision', 'verify.fallback', 'verify.coverage'] },
  ],
  'new-feature-test': [
    { title: 'Test plan', who: 'qa-test-plan', ids: ['plan.approved', 'plan.coverage.precision', 'plan.coverage.recall'] },
    { title: 'Test run', who: 'qa-test-run', ids: ['run.detection.precision', 'run.detection.recall-observed', 'defect.discovery-coverage'], lists: ['newFeature'] },
    { title: 'Automation', who: 'qa-wdio-author', ids: ['author.merged', 'author.first-ci-green', 'author.contract-coverage'] },
    { title: 'Escapes', who: 'Defects on features qa-test-run tested that people found before the AI · owner-confirmed', ids: ['escape.recall', 'escape.rate'], lists: ['escapes'] },
  ],
});

export const HEADLINE = Object.freeze({
  'automation-review': ['areview.prod-precision', 'areviewhand.conclusive', 'defect.precision'],
  'automation-fix': ['fix.success', 'fix.precision', 'fix.unauthorized'],
  'rtt-verify': ['verify.precision', 'verify.fallback', 'verify.coverage'],
  'new-feature-test': ['plan.coverage.recall', 'run.detection.precision', 'author.merged'],
});

export const LABELS = Object.freeze({
  'areview.coverage': 'Failed TCs triaged',
  'areview.prod-precision': 'Possible-prod calls that were product',
  'areview.prod-recall-observed': 'Product issues called prod first (observed)',
  'areview.misclassified': 'Product issues first called script / env',
  'areview.unchecked-prod': 'Possible-prod calls not followed up (2+ days)',
  'areview.fallback': 'Failed TCs the pipeline gave up on',
  'areview.script-precision': 'SCRIPT calls that were script',
  'areview.image-precision': 'IMAGE calls that were only a baseline change',
  'areview.field-completeness': 'Possible-prod cards complete enough to reproduce',
  'areview.rule-share': 'Assessed TCs decided by a rule (no LLM)',
  'areviewhand.conclusive': 'Hand checks that reached a verdict',
  'areviewhand.product-precision': 'Hand-check product verdicts Jira agreed with',
  'areviewhand.product-recall-observed': 'Product issues the hand check caught (observed)',
  'areviewhand.blocked-by-scope': 'Hand checks stopped by the scope guard',
  'fix.success': 'Fixes that stayed green 14 days',
  'fix.precision': 'Merged fixes that held',
  'fix.false-fix': 'Merged fixes that failed again',
  'fix.unauthorized': 'Fix PRs with an unapproved risky change',
  'verify.precision': 'AI passes not reopened in 30 days',
  'verify.fallback': 'AI fell back to a person (block)',
  'verify.coverage': 'Eligible defects the AI verified',
  'plan.approved': 'Plans that reached approval',
  'plan.coverage.precision': 'Draft scenarios kept (not noise)',
  'plan.coverage.recall': 'Expected scenarios the AI drafted',
  'run.detection.precision': 'Reported findings confirmed real',
  'run.detection.recall-observed': 'Defects the run caught (of those it could catch)',
  'defect.discovery-coverage': 'Defects on your features discovered by AI',
  'author.merged': 'Authored PRs merged',
  'author.first-ci-green': 'Merged PRs green on first CI run',
  'author.contract-coverage': 'Approved contract TCs automated in the merged PR',
  'escape.rate': 'Customer escapes',
  'escape.recall': 'Defects the AI found before people did',
});

// Defect filing reads per function: only the defects that function's workflow filed.
export const workflowLabel = (r) => ({
  'defect.precision': r.workflow === 'pipeline' ? 'Pipeline-filed defects confirmed real' : 'Run-filed defects confirmed real',
  'defect.count': r.workflow === 'pipeline' ? 'Pipeline-filed defects (all AI labels)' : 'Run-filed defects (all AI labels)',
})[r.metricId];

// A short qualifier under a tile's title (SPEC-stage-3 §6: escape recall reads "against escapes").
export const SUBTITLES = Object.freeze({
  'escape.recall': 'against escapes',
});

export const NOTES = Object.freeze({
  'author.contract-coverage': 'The contract is the TCs approved for automation (automate: yes) before qa-wdio-author runs; a hit is a spec for that TC in the merged PR.',
  'defect.precision': 'Real = a merged fix PR naming the key, or an AI verify pass. Duplicate / Not Reproducible = not real. Anything else goes to Needs your input.',
  'areview.prod-recall-observed': 'Upper bound: only misses that surfaced later.',
  'escape.recall': 'Observed: a defect nobody found is not counted. Candidates and unsettled AI defects are pending.',
  'fix.success': 'Both origins. A failed automation-review fix is a miss; one that ended as a proposal only is left out and counted apart.',
});

export const TURNAROUND_LABELS = Object.freeze({
  'turnaround.hand-verdict:areview': 'Run created → hand verdict',
  'turnaround.fix-merge': 'Fix: first attempt → PR merged',
  'turnaround.verify': 'Defect resolved → AI verify label',
  'turnaround.author-merge': 'Author run → PR merged',
  'duration.per-run:areview': 'Wall time per run',
});
