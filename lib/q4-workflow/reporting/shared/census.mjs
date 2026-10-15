export function projectCensus(goals, records, asOf) {
  const census = goals.flatMap(goal => goal.units.map(unit => {
    const source = records.find(record => record.id === unit.underlyingWorkId)
    return { goalId: goal.id, populationId: goal.population.id, unitId: unit.id, workId: unit.underlyingWorkId,
      disposition: unit.disposition, membership: structuredClone(unit.membership), applicability: structuredClone(unit.applicability),
      surface: unit.surface, artifact: structuredClone(unit.artifact), sourceIds: [...unit.sourceIds],
      capture: source ? 'saved-source' : 'not-represented', verdict: source?.verdict ?? null,
      lifecycle: source?.snapshot.lifecycle ?? 'unknown', review: source?.review ?? { state: 'unknown', reason: 'No saved source represented' },
      reviewAtCutoff: source?.review.reviewedAt && Date.parse(source.review.reviewedAt) > Date.parse(asOf) ?
        { state: 'unknown', reason: 'Selected source review is after report cutoff' } :
        source?.review ?? { state: 'unknown', reason: 'No saved source represented' } }
  }))
  return { census, workIds: [...new Set(census.map(row => row.workId).filter(Boolean))],
    customerIssueIds: [...new Set(records.map(record => record.snapshot.jiraKey).filter(Boolean))],
    reviewedResults: records.filter(record => record.review.state === 'accepted' && record.integrity.reviewable &&
      Date.parse(record.review.reviewedAt) <= Date.parse(asOf))
      .map(record => ({ id: record.id, revisionId: record.resultRevisionId, digest: record.digest,
        verdict: record.verdict, verifiedConfirmation: record.verifiedConfirmation, kind: record.kind })) }
}
