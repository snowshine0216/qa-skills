import { expect, test } from 'vitest'
import * as api from '../../goals/api.mjs'
import { request, setup, unknown } from './fixtures/inventory.mjs'
import { domainSnapshot } from './fixtures/measures.mjs'

test('prevention obligations remain explicit with no assigned authority after Trends retirement', async () => {
  const { store, cleanup } = setup()
  try {
    const p = domainSnapshot()
    await api.importGoalEvidence(request(p), { store })
    const detail = await api.readGoalEvidence({ id: p.inventoryId }, { store })
    expect(detail.protocolCoverage.prevention).toEqual({
      state: 'owning-contract-required',
      authority: 'Not assigned',
      limitation: 'Customer Defect Trends is retired; no prevention authority is assigned. Sole approver, one active trial, verification/adoption/exposure/recurrence/maturity remain owning obligations; execution and completion are not established'
    })
    expect(detail.protocolCoverage.prevention.authority).not.toContain('Triage')
    expect(detail.protocolCoverage.prevention.limitation).toMatch(/retir/i)
    expect(detail.protocolCoverage.prevention.limitation).not.toMatch(/completed|verified/i)
    expect(detail.protocolCoverage.aiScenarios.map(item => item.name))
      .toEqual(['test-generation', 'failure-triage', 'risk-based-prioritization'])
    expect(detail.protocolCoverage.knowledgeTypes.map(item => item.name))
      .toEqual(['RCA findings', 'feature summaries', 'QA plans'])
    expect(detail.protocolCoverage.knowledgeSources).toEqual(['wiki', 'Jira', 'Confluence'])
    expect(detail.protocolCoverage.constraints).toEqual([])
    expect(detail.protocolCoverage.access).toEqual({ state: 'not-established',
      limitation: 'Actual allowed/denied/revoked principals and consuming paths require independent proof' })
  } finally { cleanup() }
})

test.each(['critical-error', 'access-disclosure', 'quality-regression'])('%s remains explicit after review and cannot support benefit', async kind => {
  const { store, cleanup } = setup()
  try {
    const p = domainSnapshot(), protocol = p.goals[2].protocols[0]
    protocol.findings = [{ id: 'adverse-1', kind, state: 'observed', definition: 'Curated adverse finding', sourceIds: ['register'], evidence: [] }]
    await api.importGoalEvidence(request(p), { store })
    const d = await api.readGoalEvidence({ id: p.inventoryId }, { store })
    const reviewed = await api.reviewGoalEvidence({ id: d.id, expectedRevision: d.headRevisionId, revisionId: d.resultRevisionId,
      digest: d.digest, reviewer: 'fixture-steward', reviewedAt: '2026-10-13T10:05:00+08:00', sourceKey: 'fixture:adverse-review', action: 'accept' }, { store })
    expect(reviewed.goals[2].gaps).toContain(`${kind}:observed:adverse-1`)
    expect(reviewed.goals[2].protocols[0]).toEqual(protocol)
    expect(reviewed.attainment.state).toBe('not-evaluated')
    expect(reviewed.protocolCoverage.constraints).toEqual(expect.arrayContaining([
      expect.objectContaining({ protocolId: 'ai-protocol', findingId: 'adverse-1', status: 'owning-pause-or-revision-required' })]))
  } finally { cleanup() }
})

test('three AI scenarios and three knowledge types retain separate raw census/protocol metadata without merging campaigns', async () => {
  const { store, cleanup } = setup()
  try {
    const p = domainSnapshot(), ai = p.goals[2], base = ai.records[0]
    ai.records = ['test-generation', 'failure-triage', 'risk-based-prioritization'].map((scenario, i) =>
      ({ ...structuredClone(base), id: `scenario-${i}`, metadata: { ...structuredClone(base.metadata), scenario } }))
    for (const [i, sourceType] of ['RCA findings', 'feature summaries', 'QA plans'].entries()) ai.records.push({
      ...structuredClone(base), id: `retrieval-${i}`, type: 'retrieval', metadata: { sourceType,
        sourceSystem: ['wiki', 'Jira', 'Confluence'][i], selection: { total: 30, tuning: 6, heldOut: 24, perPrimaryType: 8 },
        answerability: unknown('Independent labels unavailable'), referenceTruth: unknown('No judged reference package'),
        formulas: { hit5: 'first relevant actual rank <=5', mrr5: 'mean of reciprocal first relevant rank <=5 on scorable completed answerable census' },
        access: { principal: unknown('Not authenticated'), policy: unknown('Not supplied'), allowed: 'gap', denied: 'gap', revoked: 'gap',
          paths: ['results', 'snippets', 'citations', 'open', 'download', 'export', 'artifacts', 'cache', 'mirrors', 'retained/new sessions'] } } })
    await api.importGoalEvidence(request(p), { store })
    const detail = await api.readGoalEvidence({ id: p.inventoryId }, { store })
    expect(detail.protocolCoverage.aiScenarios.map(item => item.records.length)).toEqual([1, 1, 1])
    expect(detail.protocolCoverage.knowledgeTypes.map(item => item.records.length)).toEqual([1, 1, 1])
    expect(detail.snapshot.goals[2].records).toEqual(ai.records)
    expect(detail.protocolCoverage.access.state).toBe('not-established')
    expect(detail.identities.resourceIds).toEqual(['shared-call'])
    expect(detail).not.toHaveProperty('combinedSuccessScore')
  } finally { cleanup() }
})

test.each([
  ['unknown scenario', p => { p.goals[2].records[0].metadata.scenario = 'constructor' }],
  ['numeric boolean', p => { p.goals[1].units[0].applicability.value = 1 }],
])('%s cannot dispatch or qualify as a known typed domain', async (_, change) => {
  const { store, cleanup } = setup()
  try { const p = domainSnapshot(); change(p); expect(await api.importGoalEvidence(request(p), { store })).toMatchObject({ exitCode: 1 }) }
  finally { cleanup() }
})

test('explicit unknown scenario membership and owning CI system metadata remain visible without narrowed retrieval rules', async () => {
  const { store, cleanup } = setup()
  try {
    const p = domainSnapshot()
    p.goals[2].records[0].metadata.scenario = unknown('Scenario applicability not reviewed')
    p.goals[4].records[0].metadata.sourceSystem = 'Jenkins'
    expect(await api.importGoalEvidence(request(p), { store })).toMatchObject({ exitCode: 0 })
    const detail = await api.readGoalEvidence({ id: p.inventoryId }, { store })
    expect(detail.snapshot.goals[2].records[0].metadata.scenario).toEqual(p.goals[2].records[0].metadata.scenario)
    expect(detail.snapshot.goals[4].records[0].metadata.sourceSystem).toBe('Jenkins')
    expect(detail.protocolCoverage.aiScenarios.map(item => item.state)).toEqual(['gap', 'gap', 'gap'])
  } finally { cleanup() }
})
