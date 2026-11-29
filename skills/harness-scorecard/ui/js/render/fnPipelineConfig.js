// Which metrics get a pipeline column group (SPEC D6): the automation-review panel and the cost panel. Pure data.
export const REVIEW_COLUMN_METRICS = Object.freeze([
  'areview.coverage', 'areview.prod-precision', 'areview.prod-recall-observed', 'areview.misclassified', 'areview.unchecked-prod',
  'areview.fallback', 'areview.script-precision', 'areview.image-precision', 'areview.field-completeness', 'areview.rule-share',
  'areviewhand.conclusive', 'areviewhand.product-precision', 'areviewhand.product-recall-observed', 'areviewhand.blocked-by-scope',
  'areview.human-minutes',
]);

export const COST_COLUMN_METRICS = Object.freeze([
  'cost.coverage:areview', 'cost.per-run:areview', 'cost.per-success:areview', 'time.active-per-run:areview',
  'areview.attempts-mean', 'areview.retry-cost-share',
]);

export const COLUMN_LABELS = Object.freeze({
  'areview.human-minutes': 'Minutes people spent on records',
  'areview.attempts-mean': 'Attempts per triaged case (mean)',
  'areview.retry-cost-share': 'Share of triage cost spent on retries',
  'cost.coverage:areview': 'Runs with reported cost',
  'cost.per-run:areview': 'USD per run',
  'cost.per-success:areview': 'USD per success',
  'time.active-per-run:areview': 'AI time per run',
});

export const ALL_PIPELINES = 'All pipelines';

// The Automation review cost block's By pipeline columns (SPEC areview-tab-disclosure D3); the review metrics by
// pipeline are each metric's own drill (/api/areview-drills), so only these are split by pipeline.
export const PIPELINE_COST_COLUMNS = Object.freeze([...COST_COLUMN_METRICS, 'areview.human-minutes']);
export const uniqueIds = PIPELINE_COST_COLUMNS;
