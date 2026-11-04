// M4 queue: an installed area whose metric has no target anywhere in the view.
const SETUP_STEP = { 'rtt-outcomes': 'jira-rtt-verification', 'script-outcomes': 'script-outcomes', 'rca-stages': 'rca-stages',
  'feature-execution': 'local-feature-execution' }

function installed(body, area) {
  const step = SETUP_STEP[area.metricId]
  if (!(body.setup ?? []).some(entry => entry.id === step)) return true
  return area.metricId === 'rtt-outcomes' && (body.rtt?.details ?? []).length > 0
}

const hasTarget = (body, metricId) => (body.targets ?? []).some(segment => segment.metricId === metricId && segment.target != null)

export function targetItems(body) {
  const effectiveDate = body.range?.startDate ?? body.range?.days?.[0] ?? null
  return (body.areas ?? []).filter(area => area.metricId && installed(body, area) && !hasTarget(body, area.metricId))
    .map(area => ({ id: `target:${area.metricId}`, key: area.name, area: area.name,
      detail: `No target applies in this view, so the card gives no verdict. Set one from ${effectiveDate}.`,
      action: { type: 'target', metricId: area.metricId, unit: area.unit, effectiveDate } }))
}
