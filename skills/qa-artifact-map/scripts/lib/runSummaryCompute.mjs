// Pure aggregation only — no file reads, no LLM call. `target` is accepted
// for interface symmetry with the other stage-aware modules (legend.mjs) and
// for a later task's narrative step; it is not consulted for the counts below.

function tallyStatus(byStatus, status) {
  return { ...byStatus, [status]: (byStatus[status] || 0) + 1 }
}

export function computeRunSummary(classifiedRows, target) {
  const byStatus = classifiedRows.reduce(
    (acc, row) => tallyStatus(acc, row.status),
    {},
  )
  const unclassifiedFiles = classifiedRows
    .filter((row) => row.stageId === 'unclassified')
    .map((row) => row.relPath)

  return {
    counts: { byStatus },
    unclassifiedFiles,
    narrative: null,
  }
}
