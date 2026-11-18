// Settle: cross-source links. Pure. (Author PRs join their features in authorPrs.mjs.)
// - defects get the merged-PR evidence count and the workflow that claimed them, with its basis:
//   a pipeline TC join, a run join, a pipeline TC named in the ticket, else the Jira Regression
//   field (Yes = pipeline, Found by new feature testing = qa-test-run; owner 2026-11-17);
// - the qa-test-run run list, for the escape marks.
// Expected defects are not settled here: run.detection reads corrected defect rows in the metric
// (metrics/runDetection.mjs, SPEC-nft-authentic §4.4), since owner answers apply on read.

// ── defects ────────────────────────────────────────────────────────────────────
const keySet = (rows, lane, keysOf) => new Set(rows.filter((r) => r.lane === lane).flatMap(keysOf))
const BASIS_WORKFLOW = Object.freeze({ 'pipeline-tc': 'pipeline', run: 'qa-test-run', 'ticket-tc': 'pipeline' })
const REGRESSION_WORKFLOW = Object.freeze({ yes: 'pipeline', 'new-feature': 'qa-test-run' })

export const linkDefects = (rows, evidence = {}) => {
  const pipeline = keySet(rows, 'pipeline-tc', (r) => r.facts.jiraKeys ?? [])
  const runs = keySet(rows, 'run-finding', (r) => (r.facts.jiraKey ? [r.facts.jiraKey] : []))
  const pipelineTcs = keySet(rows, 'pipeline-tc', (r) => (r.facts.tc ? [r.facts.tc] : []))
  const key = (r) => r.id.slice('defect:'.length)
  // The TC named in the ticket adds pipeline evidence after the existing joins (owner 2026-11-16).
  const namesPipelineTc = (r) => (r.facts.tcIds ?? []).some((tc) => pipelineTcs.has(tc))
  const basisOf = (r) => {
    if (pipeline.has(key(r))) return 'pipeline-tc'
    if (runs.has(key(r))) return 'run'
    if (namesPipelineTc(r)) return 'ticket-tc'
    return REGRESSION_WORKFLOW[r.facts.regression] ? 'regression-field' : null
  }
  const workflowOf = (r, basis) => (basis === 'regression-field' ? REGRESSION_WORKFLOW[r.facts.regression] : BASIS_WORKFLOW[basis] ?? 'other')
  return rows.map((r) => {
    if (r.lane !== 'defect') return r
    const basis = basisOf(r)
    return { ...r, facts: { ...r.facts, mergedPrs: evidence[key(r)] ?? r.facts.mergedPrs ?? 0, workflow: workflowOf(r, basis), workflowBasis: basis } }
  })
}

// ── qa-test-run runs ───────────────────────────────────────────────────────────
export const featureKeyOf = (feature) => feature.match(/^[A-Z][A-Z0-9]+-\d+/)?.[0] ?? null

export const runsFromFindings = (findings) => [...findings.reduce((m, r) => {
  const [, feature, run] = r.id.split(':')
  return m.has(`${feature}:${run}`) ? m : new Map(m).set(`${feature}:${run}`, { feature, run, date: r.date })
}, new Map()).values()]
