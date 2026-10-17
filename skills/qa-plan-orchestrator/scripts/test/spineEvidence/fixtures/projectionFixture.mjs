import { createHash } from 'node:crypto'
import { TRACEABILITY_COLUMNS } from '../../../lib/context/traceabilityRowContract.mjs'
import { buildProjectedChangeSourceContext } from '../../../lib/changeImpact/projectedChangeCoverage.mjs'
export const coordinate = { token: 'Library-Report', mode: 'authoring' }
export const sourceRef = { source_id: 'fixture', sha256: '4'.repeat(64), locator: 'line:1', quote: 'A private copy replaces the report filter.' }

export function projectionFixture() {
  const rowId = 'copy:service.copyFilter replaces all predicates'
  const obligation = { obligation_id: 'o-copy', kind: 'operation', source_refs: [{ ...sourceRef }], required_client_journey: { status: 'required', surfaces: ['Library-Report/authoring'] } }
  const authority = { featureId: 'FIX-1', dependencyDigests: { source_manifest_sha256: '0'.repeat(64), obligations_sha256: '1'.repeat(64), spine_sha256: '2'.repeat(64), decisions_sha256: '3'.repeat(64) } }
  const row = {
    row_id: rowId, obligation_ids: ['o-copy'], source_bridges: [{ obligation_id: 'o-copy', source_refs: [{ ...sourceRef }], supports: ['trigger', 'transition', 'oracle'] }],
    spine_provenance: [], decision_bridges: [], required_coordinates: [{ ...coordinate }], coordinate_exclusions: [],
    coordinate_requirements: [{ requirement_id: 'copy-library', raw_coordinate: 'Library-Report/authoring', origin: { kind: 'obligation', obligation_id: 'o-copy' }, requirement: 'required', target_coordinates: [{ ...coordinate }], source_refs: [{ ...sourceRef }], decision_bridge_ids: [], rationale: 'Exact source-required coordinate.' }],
    disposition: 'executable', contract: { product_label: 'Private report filter copy', witnesses: [{ witness_id: 'copy-private', coordinates: [{ ...coordinate }], action_fragments: ['Select Replace Report Filter with a copy of this filter.'], transition: { relation: 'replace', subject: 'report filter' }, oracle: { kind: 'visible_state', subject: 'report filter', expected: 'editable private copy', text: 'The report filter is an editable private copy.' } }] },
  }
  const spine = { feature_key: 'FIX-1', platform_matrix: [{ token: 'Library-Report', modes: ['authoring'] }], dimensions: [{ id: 'copy', source: 'fixture#line:1', values: [{ value: 'service.copyFilter replaces all predicates', required_client_journey: obligation.required_client_journey }] }], interactions: [] }
  const obligationLedger = { feature_id: 'FIX-1', obligations: [obligation] }
  const bindings = { bindings: [{ obligation_id: 'o-copy', disposition: 'represented', targets: [{ dimension_id: 'copy', value: 'service.copyFilter replaces all predicates' }] }], execution_projection: { schema: 'qpo-spine-execution-projection/v1', feature_id: 'FIX-1', ...authority.dependencyDigests, rows: [row] } }
  const planText = '- Core\n    - Copy ownership\n        - <P1> Copy remains private\n            - Applies to: Library-Report/authoring\n            - Select Replace Report Filter with a copy of this filter.\n                - The report filter is an editable private copy.\n'
  const mapping = { [rowId]: 'Copy remains private' }
  const receipt = { status: 'accepted', feature_id: 'FIX-1', ...authority.dependencyDigests }
  return { spine, obligationLedger, bindings, decisions: {}, authority, row, rowId, planText, mapping, receipt }
}

export function deepFreeze(value) {
  if (value && typeof value === 'object') { Object.values(value).forEach(deepFreeze); Object.freeze(value) }
  return value
}

export function excludedFixture() {
  const input = projectionFixture()
  const decision = { question_id: 'd-exclude', claim_key: 'claim-copy', implicated_property: 'applicability', status: 'accepted', selected_choice_id: 'not-applicable', other_payload: null,
    coverage_coordinates: [{ kind: 'platform', ...coordinate }], evidence_refs: [], choices: [{ choice_id: 'not-applicable', closing_value: { decision: 'not_applicable' } }] }
  const bridge = { bridge_id: 'bridge-copy', decision_id: 'd-exclude', question_id: 'd-exclude', claim_key: 'claim-copy', implicated_property: 'applicability', selected_choice_id: 'not-applicable', selected_value: { decision: 'not_applicable' }, effect: 'exclude',
    subject: { behavior_key: 'private-copy', coordinates: [{ ...coordinate }] }, obligation_ids: ['o-copy'], source_refs: [{ ...sourceRef }], target_row_ids: [input.rowId], rationale: 'Synthetic exact behavior exclusion.', original_coordinates: structuredClone(decision.coverage_coordinates), decision_evidence_refs: [] }
  const { contract, ...base } = input.row
  input.row = { ...base, disposition: 'excluded', reason: 'Synthetic accepted exclusion', decision_bridges: [bridge], coordinate_exclusions: [{ requirement_id: 'copy-library', coordinates: [{ ...coordinate }], decision_bridge_ids: ['bridge-copy'], reason: 'Exact source-required leg excluded.' }] }
  input.bindings.execution_projection.rows = [input.row]
  input.decisions = { 'd-exclude': decision }
  return input
}

export async function writeProjectionPacket(runDir, { fixture, decisions = fixture?.decisions ?? {}, snapshotDecisions = decisions, capturedGithub = false } = {}) {
  const { mkdir, writeFile } = await import('node:fs/promises')
  const { join } = await import('node:path')
  const { createHash } = await import('node:crypto')
  const { buildSpineCoverageReceipt } = await import('../../../lib/spineEvidence/spineCoverageReceipt.mjs')
  const json = value => `${JSON.stringify(value, null, 2)}\n`
  const hash = value => createHash('sha256').update(value).digest('hex')
  const bound = fixture ? await bindFixtureSource(fixture, hash) : null
  const input = bound?.input ?? projectionFixture()
  const source = bound?.source ?? null
  const githubBytes = capturedGithub ? { 'github:traceability': `| ${TRACEABILITY_COLUMNS.join(' | ')} |\n| ${TRACEABILITY_COLUMNS.map(()=>'---').join(' | ')} |\n`, 'github:diff': '# Captured no matching changes\n' } : {}
  const sources = [...(source ? [source] : []), ...Object.entries(githubBytes).map(([source_id,bytes])=>({source_id,source_family:'github',sha256:hash(bytes),path:`sources/${source_id.replace(':','-')}.md`}))]
  const manifest = { schema: 'qpo-spine-source-manifest/v1', feature_id: 'FIX-1', sources }
  const ledger = { schema: 'qpo-spine-source-obligations/v1', feature_id: 'FIX-1', source_manifest_sha256: hash(json(manifest)), sources, obligations: source ? input.obligationLedger.obligations : [] }
  if (!fixture) { input.bindings.bindings = []; input.row.obligation_ids = []; input.row.source_bridges = []; input.row.required_coordinates = []; input.row.coordinate_requirements = [] }
  input.row.spine_provenance = [{ kind: 'dimension-source', value: 'fixture#line:1' }]
  const snapshot = { presence: 'present', decisions: snapshotDecisions }
  const values = { source_manifest: manifest, obligations: ledger, spine: input.spine, decision_snapshot: snapshot, raw_decisions: decisions }
  const digests = Object.fromEntries(Object.entries(values).filter(([role]) => role !== 'raw_decisions').map(([role, value]) => [`${role === 'decision_snapshot' ? 'decisions' : role}_sha256`, hash(json(value))]))
  Object.assign(input.bindings.execution_projection, digests)
  values.bindings = input.bindings
  values.source_review = { feature_id: 'FIX-1', status: 'accepted', source_manifest_sha256: ledger.source_manifest_sha256, obligations_sha256: hash(json(ledger)), source_dispositions: sources.map(item=>({source_id:item.source_id,disposition:'accepted'})), missing_families: [], findings: [] }
  values.spine_review = { feature_id: 'FIX-1', status: 'accepted', ...Object.fromEntries(Object.entries(values).map(([role, value]) => [`${role === 'decision_snapshot' ? 'decisions' : role}_sha256`, hash(json(value))])) }
  const paths = { source_manifest: 'context/spine_source_manifest.json', obligations: 'context/spine_source_obligations.json', spine: 'coverage_spine.json', bindings: 'context/spine_obligation_bindings.json', decision_snapshot: 'context/spine_decision_snapshot.json', raw_decisions: 'clarification/decisions.json', source_review: 'context/spine_source_review.json', spine_review: 'context/spine_obligation_review.json' }
  await mkdir(join(runDir, 'context'), { recursive: true }); await mkdir(join(runDir, 'clarification'), { recursive: true })
  if (source) { await mkdir(join(runDir, 'sources'), { recursive: true }); await writeFile(join(runDir, source.path), input.obligationLedger.obligations[0].source_refs[0].quote + '\n') }
  if (capturedGithub) { await mkdir(join(runDir,'sources'),{recursive:true}); await Promise.all(sources.filter(item=>githubBytes[item.source_id]).map(item=>writeFile(join(runDir,item.path),githubBytes[item.source_id]))) }
  const artifacts = Object.fromEntries(Object.entries(values).map(([role, value]) => [role, { path: paths[role], bytes: json(value) }]))
  await Promise.all(Object.values(artifacts).map(row => writeFile(join(runDir, row.path), row.bytes)))
  const receipt = buildSpineCoverageReceipt({ featureId: 'FIX-1', artifacts })
  const receiptBytes = json(receipt)
  await writeFile(join(runDir, 'context/spine_coverage_receipt.json'), receiptBytes)
  await writeFile(join(runDir, 'spine_mapping.json'), json(input.mapping))
  return { ...input, receipt, artifacts, values, paths, receiptBytes }
}

export function supportingFixture() {
  const x = projectionFixture()
  const journey = { status: 'not_applicable', surfaces: [] }
  x.obligationLedger.obligations[0].required_client_journey = journey
  x.spine.dimensions[0].values[0].required_client_journey = journey
  delete x.row.contract
  Object.assign(x.row, { disposition: 'supporting-context', reason: 'Retained harness context.', required_coordinates: [], coordinate_requirements: [], coordinate_exclusions: [],
    supporting_context: { kind: 'test-harness', roles: ['stability-wait'], source_refs: structuredClone(x.obligationLedger.obligations[0].source_refs), rationale: 'Synthetic harness-only owner, independently reviewed in production.' } })
  x.row.source_bridges[0].supports = ['supporting-context']
  x.mapping = {}
  return x
}

export function plannedFixture() {
  const x = projectionFixture()
  x.row.source_bridges[0].supports.push('planned-technical-check')
  const check = { check_id: 'check-copy', row_id: x.rowId, status: 'planned', boundary: 'frontend-host', probe: { kind: 'network-capture', target: '/model/reports/{id}/embeddedFilters' }, trigger_witness_ids: ['copy-private'], obligation_ids: ['o-copy'], source_refs: structuredClone(x.obligationLedger.obligations[0].source_refs), assertions: [{ kind: 'request-method', expected: 'POST' }] }
  x.row.planned_technical_checks = [check]
  const block = `\n## Source Traceability Audit\n\n| Source | Use |\n| --- | --- |\n| fixture | Copy |\n\n<!-- qpo-planned-technical-checks:start -->\n\`\`\`json\n${JSON.stringify({ schema: 'qpo-planned-technical-checks/v1', checks: [check] })}\n\`\`\`\n<!-- qpo-planned-technical-checks:end -->\n`
  return { ...x, check, planText: x.planText + block }
}

export function technicalOccupancyFixture() {
  const x = plannedFixture()
  const prior = JSON.stringify({ schema: 'qpo-planned-technical-checks/v1', checks: [x.check] })
  const common = { claim_key: 'claim-save', status: 'accepted', coverage_coordinates: [{ kind: 'platform', ...coordinate }], evidence_refs: [] }
  const action = 'it binds on the UI action, so we can test from UI manipulation.'
  const oracle = { referent: { kind: 'request_field', locator: 'body.filterOption', label: 'Save As body.filterOption shortcut or copy' } }
  x.decisions = {
    trigger: { ...common, question_id: 'trigger', implicated_property: 'trigger_action', selected_choice_id: 'other', other_payload: action, choices: [{ choice_id: 'other', closing_value: null }] },
    oracle: { ...common, question_id: 'oracle', implicated_property: 'observable_oracle', selected_choice_id: 'chosen', choices: [{ choice_id: 'chosen', closing_value: oracle }] },
  }
  x.check.probe = { kind: 'unit-component', target: 'ReportSaveAs.test.js' }; x.check.boundary = 'test-observation'
  x.check.assertions = [{ kind: 'field', location: 'request-body', path: 'filterOption', expectation: { op: 'one-of', values: ['shortcut', 'copy'] } }]
  x.check.supporting_step = { claim_key: 'claim-save', trigger_decision_id: 'trigger', oracle_decision_id: 'oracle', action, expected: 'Filter shortcut request body: appear Save As body.filterOption shortcut or copy', coordinates: [{ ...coordinate }] }
  x.planText = x.planText.replace(prior, JSON.stringify({ schema: 'qpo-planned-technical-checks/v1', checks: [x.check] }))
  x.planText = x.planText.replace('\n## Source Traceability Audit', `            - ${action}\n                - ${x.check.supporting_step.expected}\n\n## Source Traceability Audit`)
  return x
}


async function bindFixtureSource(input, hash) {
  const { deterministicObligationId } = await import('../../../lib/spineEvidence/sourceObligations.mjs')
  const ref = input.obligationLedger.obligations[0].source_refs[0]
  const sha256 = hash(ref.quote + '\n')
  const id = deterministicObligationId({ source_id: ref.source_id, locator: ref.locator, kind: 'operation', variant_key: 'copy' })
  const replace = value => {
    if (value === 'o-copy') return id
    if (Array.isArray(value)) return value.map(replace)
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, key === 'sha256' && item === '4'.repeat(64) ? sha256 : replace(item)]))
    return value
  }
  const bound = replace(input)
  bound.obligationLedger.obligations[0].variant_key = 'copy'
  const checks = bound.bindings.execution_projection.rows.flatMap(row => row.planned_technical_checks ?? [])
  if (checks.length) bound.planText = bound.planText.replace(/```json\n[\s\S]*?\n```/, '```json\n' + JSON.stringify({ schema: 'qpo-planned-technical-checks/v1', checks }) + '\n```')
  return { input: bound, source: { source_id: ref.source_id, source_family: 'jira', sha256, path: 'sources/fixture.md' } }
}

export function changeFixture() {
  const x = projectionFixture()
  const hash = value => createHash('sha256').update(value).digest('hex')
  const patch = 'diff --git a/src/copy.ts b/src/copy.ts\n--- a/src/copy.ts\n+++ b/src/copy.ts\n@@ -1 +1 @@\n+A private copy replaces the report filter.\n'
  const cells = ['PR-1', 'pull_request', 'merged', 'copy', 'copy absent', '—', 'copy replaced', '—', 'Library-Report authoring', 'private copy']
  const trace = `| ${TRACEABILITY_COLUMNS.join(' | ')} |\n| ${TRACEABILITY_COLUMNS.map(()=>'---').join(' | ')} |\n| ${cells.join(' | ')} |\n`
  const sourceBytesById = { 'github:traceability': trace, 'github:diff': '### PR-1 — owner/repo, merged\n', 'github:PR-1': patch }
  const sourceManifest = { feature_id: 'FIX-1', sources: Object.entries(sourceBytesById).map(([source_id, bytes]) => ({ source_id, sha256: hash(bytes), source_family: 'github' })) }
  const ref = { source_id: 'github:PR-1', sha256: hash(patch), locator: 'line:5', quote: 'A private copy replaces the report filter.' }
  x.obligationLedger.obligations[0].source_refs = [ref]; x.row.source_bridges[0].source_refs = [ref]; x.row.coordinate_requirements[0].source_refs = [ref]
  const dependencyBytes = { source_manifest: JSON.stringify(sourceManifest) }
  x.receipt = { ...x.receipt, source_manifest_sha256: hash(dependencyBytes.source_manifest), bindings_sha256: hash(JSON.stringify(x.bindings)) }
  x.bindings.execution_projection.source_manifest_sha256 = x.receipt.source_manifest_sha256
  Object.assign(dependencyBytes, Object.fromEntries(Object.entries({spine:x.spine,obligations:x.obligationLedger,bindings:x.bindings,raw_decisions:x.decisions}).map(([role,value])=>[role,JSON.stringify(value)])))
  const verifiedInputs = refreshChangeFixtureBytes({ ...x, sourceManifest, sourceBytesById, dependencyBytes, receiptBytes: JSON.stringify(x.receipt) })
  const sourceContext = buildProjectedChangeSourceContext({ verifiedInputs })
  return { ...verifiedInputs, verifiedInputs, sourceContext }
}

export function componentChangeFixture() {
  const x=changeFixture()
  const ref=structuredClone(x.row.source_bridges[0].source_refs[0])
  const check={check_id:'check-component',row_id:x.rowId,status:'planned',boundary:'test-observation',probe:{kind:'unit-component',target:'Copy component'},trigger_witness_ids:['copy-private'],obligation_ids:['o-copy'],source_refs:[ref],assertions:[{kind:'request-method',expected:'POST'}]}
  x.row.planned_technical_checks=[check];x.row.source_bridges[0].supports.push('planned-technical-check')
  x.planText+='\n## Source Traceability Audit\n\n| Source | Use |\n| --- | --- |\n| GitHub/PR | Copy component |\n\n<!-- qpo-planned-technical-checks:start -->\n```json\n'+JSON.stringify({schema:'qpo-planned-technical-checks/v1',checks:[check]})+'\n```\n<!-- qpo-planned-technical-checks:end -->\n'
  x.verifiedInputs.planText=x.planText
  const refreshed=refreshChangeFixtureBytes(x)
  return {...refreshed,check:refreshed.row.planned_technical_checks[0]}
}

export function refreshChangeFixtureBytes(fixture) {
  const refreshed=structuredClone(fixture)
  const input=refreshed.verifiedInputs ?? refreshed
  if (refreshed.verifiedInputs) for (const key of ['spine','obligationLedger','bindings','decisions','receipt','mapping','planText','row','rowId']) input[key]=refreshed[key]
  const hash=value=>createHash('sha256').update(value).digest('hex')
  const values={source_manifest:input.sourceManifest,spine:input.spine,obligations:input.obligationLedger,raw_decisions:input.decisions,decision_snapshot:{presence:'present',decisions:input.decisions}}
  for (const [role,value] of Object.entries(values)) input.dependencyBytes[role]=JSON.stringify(value)
  for (const role of ['source_manifest','spine','obligations','decision_snapshot']) {
    const key=`${role==='decision_snapshot'?'decisions':role}_sha256`
    input.receipt[key]=hash(input.dependencyBytes[role]); input.bindings.execution_projection[key]=input.receipt[key]
  }
  input.dependencyBytes.bindings=JSON.stringify(input.bindings)
  input.receipt.bindings_sha256=hash(input.dependencyBytes.bindings)
  input.receipt.raw_decisions_sha256=hash(input.dependencyBytes.raw_decisions)
  input.receiptBytes=JSON.stringify(input.receipt)
  if (refreshed.verifiedInputs) {
    refreshed.receiptBytes=input.receiptBytes
    refreshed.sourceContext=buildProjectedChangeSourceContext({verifiedInputs:input})
  }
  return refreshed
}
