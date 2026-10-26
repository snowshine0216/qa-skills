const namedValue = value => typeof value === 'string' ? value : value?.state === 'known' ? value.value : null
export function protocolCoverage(goals) {
  const records = goals.flatMap(goal => goal.records)
  const declared = (type, name, field) => {
    const matches = records.filter(record => record.type === type && namedValue(record.metadata[field]) === name)
    return { name, state: matches.length ? 'source-declared' : 'gap', records: matches,
      limitation: 'Imported protocol/census metadata is not an executed evaluation' }
  }
  const constraints = goals.flatMap(goal => goal.protocols.flatMap(protocol => protocol.findings
    .filter(finding => finding.state === 'observed').map(finding => ({ goalId: goal.id, protocolId: protocol.id,
      findingId: finding.id, kind: finding.kind, status: 'owning-pause-or-revision-required', authorityUrl: protocol.authorityUrl,
      limitation: 'Retained adverse declaration requests owning review; no operational path is activated or changed' }))))
  return { constraints, aiScenarios: ['test-generation', 'failure-triage', 'risk-based-prioritization'].map(name => declared('ai-scenario', name, 'scenario')),
    knowledgeTypes: ['RCA findings', 'feature summaries', 'QA plans'].map(name => declared('retrieval', name, 'sourceType')),
    knowledgeSources: ['wiki', 'Jira', 'Confluence'],
    prevention: { state: 'owning-contract-required', authority: 'Not assigned',
      limitation: 'Customer Defect Trends is retired; no prevention authority is assigned. Sole approver, one active trial, verification/adoption/exposure/recurrence/maturity remain owning obligations; execution and completion are not established' },
    access: { state: 'not-established', limitation: 'Actual allowed/denied/revoked principals and consuming paths require independent proof' } }
}
