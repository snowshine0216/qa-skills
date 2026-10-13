export function projectMix(issues) {
  const strata = issues.map(issue => ({ product: issue.membership.product ?? null, severity: issue.membership.severity ?? null }))
  return [...new Set(strata.map(item => JSON.stringify(item)))].sort().map(key => ({ ...JSON.parse(key),
    count: strata.filter(item => JSON.stringify(item) === key).length }))
}
