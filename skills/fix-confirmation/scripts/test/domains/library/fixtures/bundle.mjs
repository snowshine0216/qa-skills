export const checkList = data => [
  { id: 'repro', action: 'submit-prompt', purpose: 'original-symptom', oracle: 'Prompt accepted: ' + data.prompt },
  { id: 'regression-1', action: 'filter-results', purpose: 'regression', oracle: 'Rows: ' + data.filter },
  { id: 'regression-2', action: 'reset-results', purpose: 'regression', oracle: 'Rows: North, South' },
].map(check => ({ ...check, required: true, applicable: true, applicabilitySource: 'Approved synthetic scope' }))

export const fixtureBundle = (fixture, options = {}) => {
  const data = options.data ?? { prompt: 'North', filter: 'North' }
  const checks = checkList(data)
  return { input: { apiVersion: 'q4-workflow/v1', permitted: true, actor: 'synthetic-operator',
    sourceKey: options.sourceKey ?? 'controlled:pass', symptom: 'Prompt fails', expectedBehavior: checks[0].oracle,
    scope: 'Synthetic Library prompt and required regressions', target: fixture.target, checks },
  library: { adapter: 'Library', mode: 'controlled-fixture', url: fixture.url, data,
    viewport: options.viewport ?? { width: 1440, height: 900 },
    authority: { permitted: true, readiness: 'verified-fixture', source: 'Owned synthetic fixture',
      target: fixture.target, data: { ...data }, origin: new URL(fixture.url).origin, dataSet: 'synthetic-regions/v1',
      actions: checks.map(check => check.action), checkIds: checks.map(check => check.id) } } }
}
