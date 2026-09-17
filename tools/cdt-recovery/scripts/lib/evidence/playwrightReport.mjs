const suiteSpecs = suite => [
  ...(suite?.specs ?? []),
  ...(suite?.suites ?? []).flatMap(suiteSpecs),
]

const reportRows = report => (report?.suites ?? []).flatMap(suiteSpecs).flatMap(spec =>
  (spec.tests ?? []).map(test => ({
    id: `${spec.title}@${test.projectName}`,
    title: spec.title,
    projectName: test.projectName,
    result: test.results?.at(-1),
  })))

const resultSetIssues = (rows, expectedIds) => {
  const observedIds = rows.map(row => row.id)
  const counts = observedIds.reduce((acc, id) => ({ ...acc, [id]: (acc[id] ?? 0) + 1 }), {})
  return {
    missing: expectedIds.filter(id => !observedIds.includes(id)),
    duplicate: Object.entries(counts).filter(([, count]) => count > 1).map(([id]) => id),
    unexpected: observedIds.filter(id => !expectedIds.includes(id)),
    incomplete: rows.filter(row => !row.result).map(row => row.id),
  }
}

export const projectPlaywrightResults = ({ report, expectedIds }) => {
  const rows = reportRows(report)
  const issues = resultSetIssues(rows, expectedIds)
  if (Object.values(issues).some(values => values.length > 0)) {
    throw new Error(`Playwright result set mismatch: ${JSON.stringify(issues)}`)
  }
  const byId = new Map(rows.map(row => [row.id, row]))
  return expectedIds.map(id => byId.get(id))
}
