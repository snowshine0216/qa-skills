export function projectCoverage(envelopes, efforts, units, missingAttempts = []) {
  const expectedUsage = [...new Set(envelopes.flatMap(envelope => envelope.coverage.expectedUsage))]
  const expectedEffort = [...new Set(envelopes.flatMap(envelope => envelope.coverage.expectedEffort))]
  const usageIds = units.map(unit => unit.identity)
  const effortIds = efforts.map(entry => entry.sourceId + '/' + entry.id)
  const missingUsage = expectedUsage.filter(id => !usageIds.includes(id))
  const missingEffort = expectedEffort.filter(id => !effortIds.includes(id))
  const omissions = [...new Set(envelopes.flatMap(envelope => envelope.coverage.omissions))]
  const scoped = !missingAttempts.length && envelopes.length > 0 && envelopes.every(envelope => envelope.coverage.status === 'complete') && omissions.length === 0
  const usageComplete = scoped && missingUsage.length === 0 && units.every(unit => expectedUsage.includes(unit.identity))
  const effortComplete = scoped && missingEffort.length === 0 && efforts.every(entry => expectedEffort.includes(entry.sourceId + '/' + entry.id))
  return { missingAttempts, expectedUsage, expectedEffort, missingUsage, missingEffort, omissions,
    status: usageComplete && effortComplete ? 'complete' : 'partial', usageComplete, effortComplete,
    declaredScope: 'independently supplied expected identities; not inferred from admitted calls' }
}
