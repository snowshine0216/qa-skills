// What each function tab shows (SPEC-by-function §1-2): sections, plain-English labels, notes. Pure data.
// The metric ids per function come from the server (/api/functions); this file only words them.

export const TABS = Object.freeze([
  { id: 'overview', name: 'Overview' },
  { id: 'automation-review', name: 'Automation review' },
  { id: 'automation-fix', name: 'Automation fix' },
  { id: 'defect-verify', name: 'Defect verify' },
  { id: 'new-feature-test', name: 'New feature test' },
  { id: 'formal-verification', name: 'Formal verification' },
  { id: 'feature-delivery', name: 'Feature delivery' },
]);

// T25: the verify tab was renamed (rtt-verify → defect-verify); a saved #rtt-verify link still opens it.
// The client's one alias map: it mirrors FUNCTION_ALIASES in scripts/lib/metrics/functions.mjs (a test
// keeps them equal; the browser cannot import server modules).
export const TAB_ALIASES = Object.freeze({ 'rtt-verify': 'defect-verify' });
export const canonicalTabId = (id) => (Object.hasOwn(TAB_ALIASES, id) ? TAB_ALIASES[id] : id);

export const INTRO = Object.freeze({
  'automation-review': 'Daily automation pipeline reviewed by automation-review: triage of the failed TCs, hand checks and defect filing. Joined on TC id.',
  'automation-fix': 'Fixes of failing automation scripts, from automation-review fix folders and direct qa-wdio-fix-jobs runs: does a fix get merged and stay green?',
  'defect-verify': 'Verification of resolved defects: does an AI pass hold, and how many eligible defects does the AI verify?',
  'new-feature-test': 'New-feature testing: test plan coverage, test run detection, Bombadil exploration by qa-test-explore, automation authored by qa-wdio-author, and escapes.',
  'feature-delivery': 'Delivery of every feature in a release (dev, QA and fixes), not only the ones the AI tested: how long it took, stage by stage, and how often it came back from validation.',
  'formal-verification': 'Behavior models (TLA+) and property-based exploration (PBT) in qa-test-plan: what each did, what it cost, and whether the base model is getting better. Counts and shares only: no targets.',
});

export const SECTIONS = Object.freeze({
  'automation-review': [
    // SPEC areview-tab-disclosure D2: `focus` metrics open with their drill; the rest wait in a closed More fold.
    { title: 'Product issue classification', who: 'automation-review (local review of the Jenkins runs)', focus: ['areview.prod-precision', 'areview.prod-recall-observed'], ids: ['areview.coverage', 'areview.prod-precision', 'areview.prod-recall-observed', 'areview.misclassified', 'areview.unchecked-prod', 'areview.fallback', 'areview.script-precision', 'areview.image-precision', 'areview.field-completeness', 'areview.rule-share'] },
    { title: 'Product issue confirmation', who: 'automation-review hand check (local hand repro)', focus: ['areviewhand.conclusive', 'areviewhand.product-recall-observed'], ids: ['areviewhand.conclusive', 'areviewhand.product-precision', 'areviewhand.product-recall-observed', 'areviewhand.blocked-by-scope'] },
    { title: 'Defect filing', who: 'AI defects on the pipeline · placed by a pipeline TC, the TC named in the ticket, or Jira Regression = Yes', focus: ['defect.precision', 'defect.count'], ids: ['defect.precision', 'defect.count'], lists: ['regression', 'untagged'], listsTitle: 'Defect lists: regression defects found by AI, and AI defects with no TC in the ticket' },
  ],
  'automation-fix': [
    { title: 'Fixes', who: 'automation-review fix folders and direct qa-wdio-fix-jobs runs · settled by the PR and 14 days of daily runs', ids: ['fix.success', 'fix.precision', 'fix.false-fix', 'fix.unauthorized'], lists: ['fixes'] },
  ],
  'defect-verify': [
    { title: 'Verify', who: 'strategy-test sessions verifying resolved defects (output/defect-verify)', ids: ['verify.precision', 'verify.coverage'], lists: ['verifyOwners'] },
  ],
  'new-feature-test': [
    { title: 'Test plan', who: 'qa-test-plan', ids: ['plan.approved', 'plan.coverage.precision', 'plan.coverage.recall'] },
    { title: 'Test run', who: 'qa-test-run', ids: ['run.detection.precision', 'run.detection.recall-observed', 'defect.discovery-coverage'] },
    // X7b: qa-test-explore outcomes from its explore_run task metrics (exploreFamily.mjs on the server).
    { title: 'Exploration', who: 'qa-test-explore (Bombadil runs on the scripted run\'s feature · Bombadil-only findings are the owner\'s triage)', ids: ['explore.candidates', 'explore.bombadil-only', 'explore.replay-rate', 'explore.live-minutes'] },
    { title: 'Automation', who: 'qa-wdio-author', ids: ['author.merged', 'author.first-ci-green', 'author.contract-coverage'] },
    { title: 'Escapes', who: 'Defects on features qa-test-run tested that people found before the AI · owner-confirmed', ids: ['escape.recall', 'escape.rate'], lists: ['escapes'] },
  ],
  // SPEC-scorecard-formal-tab §3: four sections, each a set of tiles plus one visual and its table fallback.
  'formal-verification': [
    { title: 'What TLA+ did', who: 'TLC run records, coverage records and each plan model/coverage.md Results table', ids: ['formal.tla.plans', 'formal.tla.arrow-coverage', 'formal.tla.results-placed', 'formal.tla.able-to-fail'], visual: 'tla' },
    // SPEC formal-integration S3: the heatmap and walks, then the rule board and storyboard; no metric tiles.
    { title: 'Which arrows each plan tests', who: 'each plan model/coverage.md arrows · formal/compare.json (the old plan, a hand-made judgement) · formal/walks.json', ids: [], visuals: ['heatmap', 'walks'] },
    { title: 'What the rules say', who: 'the latest check run and its report.md · the newest check run of each cfg · rule comments in the feature and base .tla · the coverage.md Results table', ids: [], visuals: ['rules', 'story'] },
    { title: 'What PBT did', who: 'Bombadil run summaries (summary.json); triage and replay are the owner\'s verdicts', ids: ['formal.pbt.runs', 'formal.pbt.replayed'], visual: 'pbt' },
    { title: 'Where the extra goes', who: 'qa-test-plan runs split by their stage trace · owner time from the review gate', ids: ['formal.cost.model-share'], visual: 'cost' },
    { title: 'Base health', who: 'references/models/registry.json and each surface backlog.md · current state, not narrowed by the time span', ids: ['formal.base.backlog-open'], visual: 'base' },
  ],
});

// The order of a function tab's blocks (SPEC-nft-tab-layout L1). 'sections': every SECTIONS entry in turn;
// { section: title }: one of them (its heading id keeps its SECTIONS index); 'cost': Cost · time · model;
// 'costSteps': Cost by step; 'breakdown': the tab's own tables; 'newFeatureDefects': the New-feature defects found by AI.
export const DEFAULT_LAYOUT = Object.freeze(['sections', 'cost', 'costSteps', 'breakdown']);
export const LAYOUTS = Object.freeze({
  // Why it did not pass (blocked, came back, skipped, not testable) sits right under the outcome cards.
  'defect-verify': Object.freeze(['dvWhy', ...DEFAULT_LAYOUT]),
  'new-feature-test': Object.freeze([
    { section: 'Test plan' }, { section: 'Test run' }, { section: 'Exploration' }, { section: 'Automation' },
    'cost', 'costSteps', 'breakdown', { section: 'Escapes' }, 'newFeatureDefects',
  ]),
});
export const layoutOf = (id) => LAYOUTS[id] ?? DEFAULT_LAYOUT;

export const HEADLINE = Object.freeze({
  'automation-review': ['areview.prod-precision', 'areviewhand.conclusive', 'defect.precision'],
  'automation-fix': ['fix.success', 'fix.precision', 'fix.unauthorized'],
  'defect-verify': ['verify.precision', 'verify.coverage'],
  'new-feature-test': ['plan.coverage.recall', 'run.detection.precision', 'author.merged'],
  'formal-verification': ['formal.tla.plans', 'formal.pbt.runs', 'formal.cost.model-share', 'formal.base.backlog-open'],
});

// What a drill row's outcome reads per metric (SPEC areview-tab-disclosure D2): hit, miss and pending in words.
export const DRILL_OUTCOMES = Object.freeze({
  'areview.coverage': { hit: 'Triaged', miss: 'Not triaged', pending: 'Pending' },
  'areview.prod-precision': { hit: 'Product', miss: 'Not product', pending: 'Not settled' },
  'areview.prod-recall-observed': { hit: 'Called prod', miss: 'Missed', pending: 'Not settled' },
  'areview.misclassified': { hit: 'Called script / env', miss: 'Called prod', pending: 'Not settled' },
  'areview.unchecked-prod': { hit: 'Not followed up', miss: 'Followed up', pending: 'Under 2 days' },
  'areview.fallback': { hit: 'Gave up', miss: 'Decided', pending: 'Pending' },
  'areview.script-precision': { hit: 'Script', miss: 'Not script', pending: 'Not settled' },
  'areview.image-precision': { hit: 'Baseline only', miss: 'Not baseline only', pending: 'Not settled' },
  'areview.field-completeness': { hit: 'Complete', miss: 'Incomplete', pending: 'Pending' },
  'areview.rule-share': { hit: 'Rule', miss: 'LLM', pending: 'Pending' },
  'areviewhand.conclusive': { hit: 'Verdict', miss: 'No verdict', pending: 'Pending' },
  'areviewhand.product-precision': { hit: 'Jira agreed', miss: 'Jira disagreed', pending: 'Jira not settled' },
  'areviewhand.product-recall-observed': { hit: 'Caught', miss: 'Missed', pending: 'Not settled' },
  'areviewhand.blocked-by-scope': { hit: 'Stopped', miss: 'Ran', pending: 'Pending' },
  'defect.precision': { hit: 'Real', miss: 'Not real', pending: 'Needs your input' },
  'defect.count': { hit: 'Filed', miss: 'Filed', pending: 'Filed' },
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
  'areview.attempts-mean': 'Attempts per triaged case (mean)',
  'areview.retry-cost-share': 'Share of triage cost spent on retries',
  'areview.human-minutes': 'Minutes people spent on records',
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
  'verify.not-testable': 'Not AI-testable (the AI cannot verify it)',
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
  'explore.candidates': 'Confirmed explore candidates',
  'explore.bombadil-only': 'Bombadil-only findings triaged real',
  'explore.replay-rate': 'Explore replays confirmed',
  'explore.live-minutes': 'Explore invocation live minutes',
  'escape.recall': 'Defects the AI found before people did',
  'delivery.lead-time': 'Lead time',
  'delivery.stage-time.dev': 'Dev',
  'delivery.stage-time.wait': 'Waiting for QA',
  'delivery.stage-time.validation': 'Validation',
  'delivery.loop-backs': 'Loop-backs',
  'rework.count': 'Rework',
  'regression.during-test': 'R1: regressions found in test',
  'rework.time': 'Rework time',
  'rework.by-fixer': 'Who fixed the rework',
  'moss.wasted': 'Wasted MOSS PRs',
  'moss.close-reason': 'Why MOSS PRs were closed',
  'regression.after-delivery': 'R2: regressions after delivery',
  'customer.by-feature': 'Customer defects by feature',
  'attribution.checked': 'Attributions checked',
  'formal.tla.plans': 'Plans with a behavior model',
  'formal.tla.arrow-coverage': 'Model arrows covered by a case',
  'formal.tla.results-placed': 'Model results placed in the plan',
  'formal.tla.able-to-fail': 'Models that were able to fail',
  'formal.pbt.runs': 'PBT runs',
  'formal.pbt.replayed': 'User-visible leads that replayed',
  'formal.cost.model-share': 'Model steps share of plan USD',
  'formal.base.backlog-open': 'Open base backlog rows',
});

// The Overview card's names for the Formal verification headline (SPEC-scorecard-formal-tab §5).
export const CARD_LABELS = Object.freeze({
  'formal.tla.plans': 'Plans with a model',
  'formal.pbt.runs': 'PBT runs',
  'formal.cost.model-share': 'Model share of plan cost',
  'formal.base.backlog-open': 'Open base backlog',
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
  'formal.tla.arrow-coverage': 'Latest coverage record per plan; arrows the check could not map stay misses.',
  'formal.tla.results-placed': 'Placed = went to a Qn, an alignment row, a case or a BG backlog row.',
  'formal.tla.able-to-fail': 'The able-to-fail copy broke a rule the latest check run holds.',
  'formal.pbt.replayed': 'Gate: reproduced in at least 2 of 3 human-paced replays. A lead not replayed yet is pending.',
  'explore.bombadil-only': 'Triaged real by the owner and not among the scripted run\'s candidates. An untriaged run is not counted (partial).',
  'explore.replay-rate': 'CONFIRMED (auto-reduced) replays ÷ the replays the explore run gated.',
  'formal.cost.model-share': 'model-author + model-run + coverage USD ÷ the plan run USD, over plan runs with a stage trace.',
});

export const TURNAROUND_LABELS = Object.freeze({
  'turnaround.hand-verdict:areview': 'Run created → hand verdict',
  'turnaround.fix-merge': 'Fix: first attempt → PR merged',
  'turnaround.verify': 'Defect resolved → AI verify label',
  'turnaround.author-merge': 'Author run → PR merged',
  'duration.per-run:areview': 'Wall time per run',
});

// How a tab groups "Records behind this" (owner, 2026-11-27): New feature test by feature; the rest stay flat.
export const RECORD_GROUPS = Object.freeze({ 'new-feature-test': 'feature' });
