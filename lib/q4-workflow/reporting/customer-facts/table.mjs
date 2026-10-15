const labels = ['Quarter', 'Cutoff', 'Maturity', 'Eligible', 'Fixed', 'Fixed proportion', 'Sample', 'Median', 'p75',
  'Measured', 'Missing', 'Invalid', 'Unknown membership', 'Unknown state', 'Unknown disposition', 'Unresolved', 'Dispositions', 'Aging']
const cells = line => line.trim().replace(/^\||\|$/g, '').split('|').map(value => value.trim())
const text = value => value === null ? 'no qualifying events' : String(value)

function quarterCells(key, quarter) {
  const aging = quarter.issues.filter(issue => issue.clock.state === 'unresolved')
    .map(issue => `${issue.key}:${issue.agingDays ?? 'unknown'}`).join(', ') || 'none'
  const dispositions = Object.entries(quarter.dispositions).map(([name, count]) => `${name}:${count}`).join(', ') || 'none'
  return [key, quarter.cutoff, quarter.maturity, quarter.eligible, quarter.fixed, quarter.fixedProportion,
    quarter.sample, quarter.median, quarter.p75, quarter.measured, quarter.missing, quarter.invalid,
    quarter.unknownMembership, quarter.unknownState, quarter.unknownDisposition, quarter.unresolved, dispositions, aging].map(text)
}
export function readableTable(text, projection) {
  const lines = text.split('\n').filter(line => line.trim().startsWith('|')).map(cells)
  const header = lines.find(row => labels.every(label => row.includes(label)))
  if (!header) return false
  return ['Q3', 'Q4'].every(key => {
    const row = lines.find(row => row[header.indexOf('Quarter')] === key)
    return row && quarterCells(key, projection.quarters[key]).every((value, index) => row[header.indexOf(labels[index])] === value)
  })
}
