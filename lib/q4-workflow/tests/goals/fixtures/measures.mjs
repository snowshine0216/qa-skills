import { snapshot, known, unknown, asOf } from './inventory.mjs'
export function metric(denominator = known(10)) {
  return { id: 'planned-coverage', name: 'Planned coverage', definition: 'Obligations mapped to valid checks / known applicable obligations',
    version: 'accepted-930-v1', unitRule: 'Reviewed applicable obligations on the exact declared target', populationId: 'population-feature',
    sourceIds: ['register'], numerator: known(8), denominator, sample: known(10), declaredRatio: known(0.8),
    cutoff: asOf, timezone: 'Asia/Shanghai', maturity: { state: 'partial', reason: 'Midmonth fixture' },
    comparability: { state: 'unknown', reason: 'No baseline collected' }, review: { state: 'accepted', reviewer: 'fixture-source-reviewer' },
    evidence: [], limitations: ['Conditional declaration, not independently evaluated truth'],
    claims: [{ kind: 'attainment', declaration: known(true), sourceIds: ['register'] }] }
}
export function domainSnapshot() {
  const result = snapshot()
  const types = ['customer', 'feature', 'ai-scenario', 'learning', 'ci', 'collaboration']
  const metadata = [
    { jiraProxy: unknown('No authoritative historical cohort'), customerRecovery: unknown('No support proof') },
    { obligations: { planned: ['o1'], executed: ['o1'], passed: [] }, freeze: unknown('No release-owner freeze'),
      landing: known(asOf), tcms: unknown('No result reference'), readout: { state: 'draft' }, postponements: [{ id: 'P1', decision: 'pending' }] },
    { scenario: 'test-generation', baseline: 'Actual current assisted workflow', selection: { total: 20, tuning: 5, heldOut: 15 },
      frozenInputs: { scope: 'curated', referenceLabelsInInput: false }, cases: [{ id: 'case-1', disposition: 'blocked' }],
      quality: { mandatoryCriteria: [{ id: 'oracle', definition: 'Correct expected behavior', result: 'unknown' }], criticalErrors: 'unknown' },
      followup: { days: 7, state: 'partial' }, effort: unknown('All-actor minutes not supplied'),
      formula: 'median of paired (baseline - assisted) / baseline percentages; not ratio of medians' },
    { assignments: [{ id: 'course-1', due: asOf, waiver: unknown('No waiver'), amendments: [], completion: unknown('No completion') }],
      overdueEpisodes: [{ startedAt: asOf, state: 'reported' }], application: { state: 'planned' }, sharing: { state: 'draft' } },
    { groups: [{ id: 'g1', initial: 'aborted', eventual: 'passed', attempts: ['a1', 'a2'], exposure: 1 }],
      flake: { classification: 'unknown', reason: 'Rerun success insufficient' }, inventoryDeltas: { skipped: ['t1'], quarantined: [], added: [], removed: [] } },
    { invitedUsers: ['u1'], tasks: [{ id: 'task-1', attempts: 3 }], actualUse: unknown('No actual task proof'),
      commitments: [{ id: 'c1', deadline: asOf }], feedback: [{ judgment: 'not-useful', sourceId: 'register' }], send: unknown('Draft is not send') },
  ]
  result.goals.forEach((goal, i) => { goal.records = [{ id: `record-${goal.id}`, type: types[i], version: 'fixture/v1',
    state: 'gap', asOf, sourceIds: ['register'], metadata: metadata[i], evidence: [], limitations: ['Curated'] }] })
  result.goals[1].metrics = [metric()]
  result.goals[2].protocols = [{ id: 'ai-protocol', authorityUrl: result.authorities[3].url,
    version: 'accepted-928-v1', definition: 'Full incorporated AI protocol', state: 'gap', sourceIds: ['register'],
    metadata: metadata[2], obligations: [{ id: 'mandatory-quality', definition: 'Every mandatory criterion and no critical error',
      state: 'gap', sourceIds: ['register'], evidence: [], limitations: ['No evaluation performed'] }],
    findings: [], evidence: [], limitations: ['Protocol retained, not evaluated'] }]
  return result
}
