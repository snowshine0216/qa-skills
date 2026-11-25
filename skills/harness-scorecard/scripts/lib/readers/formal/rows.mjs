// Formal lane rows (SPEC-scorecard-formal-tab §1). Pure. The id is `formal:<kind>:<key>`; facts.kind is
// the row kind (tlc-run, coverage, result, pbt-run, surface, backlog-item, plan, and per model plan arrow, compare, walks, model); the source kind names
// the receipt that owns it (collector/families.mjs): formal-tlc-*, formal-plan-*, formal-pbt-*,
// formal-base-*.
const KEY = /^([A-Z][A-Z0-9_]*)-\d+/
const DAY = /^\d{4}-\d{2}-\d{2}/

export const SOURCE_KINDS = Object.freeze({
  'tlc-run': 'formal-tlc-run',
  coverage: 'formal-plan-coverage',
  result: 'formal-plan-result',
  plan: 'formal-plan-folder',
  arrow: 'formal-plan-arrow',
  compare: 'formal-plan-compare',
  walks: 'formal-plan-walks',
  model: 'formal-plan-model',
  'pbt-run': 'formal-pbt-run',
  surface: 'formal-base-surface',
  'backlog-item': 'formal-base-backlog',
})

// The Jira project of a plan folder or feature key (BCIN-6386-formal → BCIN), else null.
export const projectOf = (text) => KEY.exec(text ?? '')?.[1] ?? null

// The feature key a plan folder names (BCIN-6386-formal → BCIN-6386), else null.
export const featureKeyOf = (folder) => /^[A-Z][A-Z0-9_]*-\d+/.exec(folder ?? '')?.[0] ?? null

// The first ISO day among the candidates (instants or days), else the read day.
export const dayOf = (candidates, readAt) => [...candidates, readAt].find((v) => typeof v === 'string' && DAY.test(v)).slice(0, 10)

// { kind, key, date, project, facts, ref, hash, readAt } → one ledger row.
export const formalRow = ({ kind, key, date, project = null, facts, ref, hash = null, readAt }) => ({
  id: `formal:${kind}:${key}`, lane: 'formal', date, project, view: null, job: null, model: null,
  facts, source: { kind: SOURCE_KINDS[kind], ref, hash, readAt },
})
