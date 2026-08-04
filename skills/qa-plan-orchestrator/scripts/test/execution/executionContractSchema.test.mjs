// Task 6 Step 3: v1/v2 schema validation for qa_execution_contract.json
// sidecar — fail-closed on unknown schema versions, campaign required fields,
// non-empty check action/oracle, status/route/kind enums, probe allowlist,
// deferred approval shape, reset contracts, manual-gate owner rules.
import { describe, it, expect } from 'vitest'
import { buildExecutionContract } from '../../lib/execution/executionContractBuilder.mjs'
import { validateExecutionContract } from '../../lib/execution/executionContractSchema.mjs'
import { riskVectorSemanticId } from '../../lib/risk/semanticId.mjs'

const FEATURE = 'BCIN-9100'
const RISK = {
  kind: 'state-transition',
  priority: 'P0',
  oracle: 'grid rows re-sort by the saved hierarchical definition',
  source_refs: [`jira_issue_${FEATURE}.md#outline`],
  preconditions: ['report-open'],
  transitions: ['sort-definition-saved'],
  boundaries: [],
  coordinates: ['Library-Report/authoring'],
  change_ids: ['CHG-7'],
  evidence_status: 'available',
}
const riskId = riskVectorSemanticId(RISK)
const typedGateSchema = {
  evidence_schema_version: '3.0.0',
  schema_id: 'manual-evidence-v3',
  route_id: 'manual-route',
  scope: 'general',
  summary: 'Route-specific evidence required to close this manual gate.',
  required_fields: [
    { name: 'operator', type: 'string', required: true },
    { name: 'captured_at', type: 'string', required: true, format: 'date-time' },
    { name: 'result', type: 'string', required: true, enum: ['pass', 'fail', 'blocked'] },
  ],
  required_artifacts: [{ id: 'observable', kind: 'screenshot', required: true, artifact_ref_required: true, redaction_profile: 'strict' }],
  required_assertions: [{ name: 'observable_matches', evaluator: 'manual', required: true }],
  redaction_rules: [{ field: 'credentials', action: 'redact', proof_required: true }],
}
const typedGate = (owner, scope = owner.startsWith('api') ? 'api' : 'general') => ({
  owner,
  evidence_instructions: 'Capture the observable, build, timestamp, and redaction proof.',
  evidence_schema: { ...typedGateSchema, scope },
})

const validContract = (over = {}) => buildExecutionContract({
  featureId: FEATURE,
  planSha256: 'a'.repeat(64),
  scenarios: [{
    id: 'scenario-01',
    title: 'Toggle hierarchical sort and apply',
    priority: 'P2',
    risk_refs: [riskId],
    steps: [{ action: 'Toggle the hierarchical checkbox and apply', expected: 'Grid rows re-sort by the saved definition' }],
    matrix: [{ surface: 'Library-Report', mode: 'authoring' }],
    iterates: [],
    rawText: 'From Common Setup CS-su-p2-3',
  }],
  riskVectors: [{ ...RISK, id: riskId }],
  evidenceNamedCoordinates: ['Library-Report'],
  ...over,
})

const failuresOf = (mutate) => {
  const contract = validContract()
  const mutated = mutate(structuredClone(contract))
  return validateExecutionContract(mutated ?? contract).failures.join('\n')
}

describe('validateExecutionContract', () => {
  it('accepts a builder-produced contract', () => {
    expect(validateExecutionContract(validContract())).toEqual({ ok: true, failures: [] })
  })

  it('accepts a gated v3 API target without a fabricated UI master', () => {
    const contract = validContract({
      fixturesRequired: false,
      scenarios: [{
        id: 'scenario-01',
        title: 'Admin REST rejects an invalid subscription definition',
        priority: 'P0',
        risk_refs: [riskId],
        route: 'api',
        steps: [{ action: 'POST the invalid definition', expected: 'The API returns the documented validation error' }],
        matrix: [],
        iterates: [],
        rawText: 'Route: api',
      }],
      manualGates: {
        api: typedGate('api-qa'),
      },
    })

    expect(contract.execution_contract_schema_version).toBe(3)
    expect(contract.campaigns[0].master).toBeNull()
    expect(contract.campaigns[0].status).toBe('manual_required')
    expect(contract.manual_gates).toEqual([
      expect.objectContaining({
        campaign_id: contract.campaigns[0].id,
        route: 'api',
        owner: 'api-qa',
        evidence_schema: expect.objectContaining({ evidence_schema_version: '3.0.0' }),
      }),
    ])
    expect(validateExecutionContract(contract)).toEqual({ ok: true, failures: [] })
  })

  it('accepts a manual non-UI target when its P0 gate owner and evidence schema are explicit', () => {
    const contract = validContract({
      fixturesRequired: false,
      scenarios: [{
        id: 'scenario-01', title: 'Inspect the exported package', priority: 'P0', risk_refs: [riskId],
        route: 'manual', steps: [{ action: 'Inspect the package', expected: 'The package contains the documented metadata' }],
        matrix: [], iterates: [], rawText: 'Route: manual',
      }],
      manualGates: { manual: typedGate('release-qa') },
    })
    expect(contract.campaigns[0].execution_target.kind).toBe('route')
    expect(validateExecutionContract(contract)).toEqual({ ok: true, failures: [] })
  })

  it('accepts a P0 campaign bound only to a typed environment prerequisite', () => {
    const title = 'Toggle hierarchical sort and apply'
    const contract = validContract({
      fixturesRequired: true,
      prerequisites: [{ name: 'AUTH_Editor', kind: 'account', scenarios: [title] }],
    })

    expect(contract.campaigns[0].fixture_binding).toBe('unbound')
    expect(contract.campaigns[0].dependency_binding.status).toBe('bound')
    expect(validateExecutionContract(contract)).toEqual({ ok: true, failures: [] })
  })

  it('fails closed on an unknown schema version without interpreting anything else', () => {
    const result = validateExecutionContract({ ...validContract(), execution_contract_schema_version: 99, campaigns: 'garbage' })
    expect(result.ok).toBe(false)
    expect(result.failures).toHaveLength(1)
    expect(result.failures[0]).toMatch(/unsupported execution_contract_schema_version "99".*fail closed/)
  })

  it('rejects a wrong browser coverage contract version and a bad plan digest', () => {
    expect(failuresOf((c) => ({ ...c, browser_coverage_contract_version: 2 }))).toMatch(/browser_coverage_contract_version must be 3/)
    expect(failuresOf((c) => ({ ...c, plan_sha256: 'not-a-digest' }))).toMatch(/plan_sha256 must be the sha-256/)
  })

  it('rejects consumer-owned frozen-unit fields in a planner sidecar', () => {
    const failures = failuresOf((c) => ({ ...c, coverage_contract_version: 3, execution_units: [] }))
    expect(failures).toMatch(/coverage_contract_version is consumer-owned/)
    expect(failures).toMatch(/execution_units is consumer-owned/)
  })

  it('rejects empty check actions and oracles', () => {
    expect(failuresOf((c) => { c.campaigns[0].checks[0].action = ' '; return c })).toMatch(/action is empty/)
    expect(failuresOf((c) => { c.campaigns[0].checks[0].oracle = ''; return c })).toMatch(/oracle is empty/)
  })

  it('rejects a campaign with zero checks', () => {
    expect(failuresOf((c) => { c.campaigns[0].checks = []; return c })).toMatch(/zero checks/)
  })

  it('rejects a state-mutating campaign whose reset contract is absent or evidence-free', () => {
    expect(failuresOf((c) => { c.campaigns[0].reset_strategy = { kind: 'none', evidence_ref: null }; return c }))
      .toMatch(/state-mutating campaign requires a real reset contract/)
    expect(failuresOf((c) => { c.campaigns[0].reset_strategy = { kind: 'restore_fixture', evidence_ref: '' }; return c }))
      .toMatch(/state-mutating campaign requires a real reset contract/)
    expect(failuresOf((c) => { delete c.campaigns[0].reset_strategy; return c })).toMatch(/reset_strategy\.kind/)
  })

  it('rejects contradictory idempotence (mutations declared but idempotent true)', () => {
    expect(failuresOf((c) => { c.campaigns[0].idempotent = true; return c })).toMatch(/contradictory state contract/)
  })

  // BCIN-8194: the builder no longer CAN emit `route: browser` on an Android master, but a
  // contract reaching this validator may be hand-edited, machine-generated, or frozen by an
  // older builder. The run that motivated this shipped 20 campaigns whose routes and master
  // surfaces disagreed and raised zero validation failures — the mismatch only surfaced two
  // stages later, as nine undispatchable units and two human-approved gate waivers.
  it('rejects a campaign whose route contradicts its master surface', () => {
    expect(failuresOf((c) => {
      c.campaigns[0].master.surface = 'Android-Subscription'
      return c
    })).toMatch(/Android-Subscription.*mobile coordinate.*route "browser"/s)
  })

  it('accepts a route that matches its master surface, and stays silent on unregistered platforms', () => {
    const gated = validContract()
    gated.campaigns[0].master.surface = 'Android-Subscription'
    gated.campaigns[0].route = 'mobile'
    gated.campaigns[0].status = 'manual_required'
    gated.manual_gates = [{
      campaign_id: gated.campaigns[0].id,
      route: 'mobile',
      owner: 'mobile-qa',
      evidence_instructions: 'Capture the observable, build, timestamp, and redaction proof.',
      evidence_schema: typedGateSchema,
      reason: 'no mobile client on the browser host',
    }]
    expect(validateExecutionContract(gated).failures.filter((f) => /master surface/.test(f))).toEqual([])
    // An unregistered platform is the surface registry growing past the route table, which
    // is the resolver's decision to report, not a contract-shape failure to invent.
    expect(failuresOf((c) => { c.campaigns[0].master.surface = 'Wearable-Dashboard'; return c }))
      .not.toMatch(/master surface/)
  })

  it('rejects unknown route/status/canary enums', () => {
    expect(failuresOf((c) => { c.campaigns[0].route = 'teleport'; return c })).toMatch(/route "teleport"/)
    expect(failuresOf((c) => { c.campaigns[0].status = 'running'; return c })).toMatch(/status "running"/)
    expect(failuresOf((c) => { c.campaigns[0].canaries = [{ surface: 'S', mode: '', kind: 'optional', unlock_when: 'master_pass' }]; return c }))
      .toMatch(/kind must be one of mandatory\/budget\/diagnostic/)
  })

  it('rejects a mandatory canary that does not unlock on master_pass', () => {
    expect(failuresOf((c) => { c.campaigns[0].canaries = [{ surface: 'S', mode: '', kind: 'mandatory', unlock_when: 'always' }]; return c }))
      .toMatch(/mandatory and must unlock on master_pass only/)
  })

  it('rejects a missing master and unreasoned rejected coordinates', () => {
    expect(failuresOf((c) => { c.campaigns[0].master = null; return c })).toMatch(/compatibility master projection/)
    expect(failuresOf((c) => { c.campaigns[0].execution_target.rejected_coordinates = [{ surface: 'S', reason: '' }]; return c }))
      .toMatch(/execution_target\.rejected_coordinates\[0\] needs surface and reason/)
  })

  it('keeps schema-v1 sidecars readable', () => {
    const legacy = validContract()
    legacy.execution_contract_schema_version = 1
    for (const campaign of legacy.campaigns) delete campaign.execution_target
    expect(validateExecutionContract(legacy)).toEqual({ ok: true, failures: [] })
  })

  it('requires trusted caller opt-in to read v2 legacy gates and rejects v3 downgrades by default', () => {
    const contract = validContract({
      fixturesRequired: false,
      scenarios: [{
        id: 'scenario-01', title: 'Inspect the exported package', priority: 'P0', risk_refs: [riskId],
        route: 'manual', steps: [{ action: 'Inspect the package', expected: 'Metadata is present' }],
        matrix: [], iterates: [], rawText: 'Route: manual',
      }],
      manualGates: { manual: { owner: 'release-qa', evidence_schema: 'package hash + checklist' } },
    })

    expect(validateExecutionContract(contract).failures.join('\n')).toMatch(/legacy string is not accepted/)
    const downgraded = { ...contract, execution_contract_schema_version: 2 }
    expect(validateExecutionContract(downgraded).failures.join('\n')).toMatch(/legacy string is not accepted/)
    expect(validateExecutionContract(downgraded, { allowLegacyManualGates: true }))
      .toEqual({ ok: true, failures: [] })
  })

  it('rejects an unapproved deferral (missing approval fields)', () => {
    const failures = failuresOf((c) => ({ ...c, deferred_coverage: [{ risk_id: riskId, reason: 'trim' }] }))
    expect(failures).toMatch(/deferred_coverage\[0\]: estimated_cost is required/)
    expect(failures).toMatch(/approved_by is required.*silent trimming/)
  })

  it('rejects a P0 campaign marked deferred', () => {
    expect(failuresOf((c) => {
      c.campaigns[0].status = 'deferred'
      return c
    })).toMatch(/campaign cannot start deferred/)
  })

  it('rejects every other completion-exempt status on P0/P1 campaigns', () => {
    for (const status of ['conditional', 'blocked', 'unsupported']) {
      expect(failuresOf((c) => {
        c.campaigns[0].status = status
        return c
      })).toMatch(new RegExp(`P0 campaign cannot start ${status}`))
    }
  })

  it('rejects completion-exempt initial statuses after a priority downgrade', () => {
    for (const status of ['conditional', 'blocked', 'unsupported']) {
      expect(failuresOf((c) => {
        c.campaigns[0].priority = 'P2'
        c.campaigns[0].status = status
        return c
      })).toMatch(new RegExp(`P2 campaign cannot start ${status}`))
    }
  })

  it('rejects a P2 deferred campaign because approved trims are contract metadata', () => {
    const p2Risk = { ...RISK, priority: 'P2', transitions: ['deferred-transition'] }
    const p2RiskId = riskVectorSemanticId(p2Risk)
    const contract = validContract({
      scenarios: [{
        id: 'scenario-01', title: 'Deferred compatibility check', priority: 'P2', risk_refs: [p2RiskId],
        steps: [{ action: 'Exercise the compatibility path', expected: 'The documented result is observed' }],
        matrix: [{ surface: 'Library-Report', mode: 'authoring' }], iterates: [], rawText: '',
      }],
      riskVectors: [{ ...p2Risk, id: p2RiskId }],
    })
    contract.campaigns[0].status = 'deferred'

    expect(validateExecutionContract(contract).failures.join('\n'))
      .toMatch(/campaign cannot start deferred/)
  })

  it('rejects a deferred campaign after priority downgrade even with a matching approval', () => {
    const contract = validContract()
    contract.campaigns[0].priority = 'P2'
    contract.campaigns[0].status = 'deferred'
    contract.deferred_coverage = [{
      risk_id: riskId,
      estimated_cost: '1h',
      reason: 'accepted',
      approval_role: 'qa lead',
      approved_by: 'operator',
    }]

    expect(validateExecutionContract(contract).failures.join('\n'))
      .toMatch(/campaign cannot start deferred/)
  })

  it('rejects probes outside the sanitized allowlist', () => {
    const probe = { probe_id: 'probe_00000000', display_id: 'FB-1', fixture: 'F', capability: 'author', evidence_required: ['surface', 'auth_token'], targets: ['strategy-knowledge'] }
    expect(failuresOf((c) => ({ ...c, knowledge_feedback: [probe] }))).toMatch(/"auth_token" is outside the sanitized allowlist/)
  })

  it('requires a gate for every gated route and rejects unsigned P0/P1 gates', () => {
    const manual = validContract({
      scenarios: [{
        id: 'scenario-01', title: 'Manual-only verification', priority: 'P2', risk_refs: [riskId],
        route: 'manual',
        steps: [{ action: 'Verify printed export layout', expected: 'Export matches the saved sort order' }],
        matrix: [{ surface: 'Library-Report', mode: 'authoring' }], iterates: [], rawText: 'From Common Setup CS-su-p2-3',
      }],
    })
    // Builder emits the gate with null owner when no assignment exists — the
    // schema is what refuses it for a P0/P1 campaign.
    const result = validateExecutionContract(manual)
    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/requires an explicit gate owner and evidence schema/)

    const missingGate = structuredClone(manual)
    missingGate.manual_gates = []
    expect(validateExecutionContract(missingGate).failures.join('\n')).toMatch(/requires an explicit manual_gates\[\] entry/)
  })

  it('rejects a gated campaign whose status is not manual_required', () => {
    const contract = validContract({
      scenarios: [{
        id: 'scenario-01', title: 'Verify the API response', priority: 'P0', risk_refs: [riskId],
        route: 'api', steps: [{ action: 'Call the endpoint', expected: 'The response matches the contract' }],
        matrix: [], iterates: [], rawText: 'Route: api',
      }],
      manualGates: { api: typedGate('api-qa') },
    })
    contract.campaigns[0].status = 'pending'

    expect(validateExecutionContract(contract).failures.join('\n'))
      .toMatch(/route "api" requires status "manual_required"/)
  })

  it('rejects manual_required status on an ungated route', () => {
    const contract = validContract()
    contract.campaigns[0].status = 'manual_required'

    expect(validateExecutionContract(contract).failures.join('\n'))
      .toMatch(/status "manual_required" requires a gated route/)
  })

  it('rejects a manual gate whose route does not match its campaign', () => {
    const contract = validContract({
      scenarios: [{
        id: 'scenario-01', title: 'Verify the API response', priority: 'P0', risk_refs: [riskId],
        route: 'api', steps: [{ action: 'Call the endpoint', expected: 'The response matches the contract' }],
        matrix: [], iterates: [], rawText: 'Route: api',
      }],
      manualGates: { api: typedGate('api-qa') },
    })
    contract.manual_gates[0].route = 'manual'

    expect(validateExecutionContract(contract).failures.join('\n'))
      .toMatch(/gate route "manual" does not match campaign route "api"/)
  })

  it('requires owner and evidence schema on lower-priority gated campaigns', () => {
    const p2Risk = { ...RISK, priority: 'P2', transitions: ['telemetry-sampled'] }
    const p2RiskId = riskVectorSemanticId(p2Risk)
    const contract = validContract({
      scenarios: [{
        id: 'scenario-01', title: 'Sample API telemetry', priority: 'P2', risk_refs: [p2RiskId],
        route: 'api', steps: [{ action: 'Call the endpoint', expected: 'The response is captured' }],
        matrix: [], iterates: [], rawText: 'Route: api',
      }],
      riskVectors: [{ ...p2Risk, id: p2RiskId }],
    })

    expect(validateExecutionContract(contract).failures.join('\n'))
      .toMatch(/campaign CMP-1 requires an explicit gate owner and evidence schema/)
  })

  it('rejects unresolved depends_on and duplicate campaign ids', () => {
    expect(failuresOf((c) => { c.campaigns[0].depends_on = ['campaign_ffffffff']; return c })).toMatch(/does not resolve to a campaign/)
    expect(failuresOf((c) => ({ ...c, campaigns: [c.campaigns[0], structuredClone(c.campaigns[0])] }))).toMatch(/duplicates campaign id/)
  })

  // --- Fix round 1 / Finding 1(b): fixture_binding discriminator -------------
  it('rejects a P0/P1 campaign with an unbound dependency, accepts none_required, rejects an unknown fixture value', () => {
    expect(failuresOf((c) => {
      c.campaigns[0].dependency_binding = { status: 'unbound', prerequisites: [], reason: 'not resolved' }
      return c
    })).toMatch(/dependency_binding is "unbound" on a P0\/P1 campaign/)
    expect(failuresOf((c) => {
      c.campaigns[0].dependency_binding = { status: 'none_required', prerequisites: [], reason: 'explicit' }
      return c
    })).toBe('')
    expect(failuresOf((c) => { c.campaigns[0].fixture_binding = 'bogus'; return c }))
      .toMatch(/fixture_binding must be one of bound\/none_required\/unbound/)
  })

  // --- Fix round 1 / Finding 3: zero-campaign contract is schema-valid -------
  it('rejects a contract with zero campaigns as likely parse drift', () => {
    expect(failuresOf((c) => ({ ...c, campaigns: [] }))).toMatch(/campaigns\[\] is empty.*parse drift/i)
  })

  // --- Fix round 1 / Minor: schema fail-closed consistency -------------------
  it('rejects non-array campaigns/knowledge_feedback/checks[].values instead of silently coercing to empty', () => {
    expect(failuresOf((c) => ({ ...c, campaigns: 'nope' }))).toMatch(/campaigns must be an array/)
    expect(failuresOf((c) => ({ ...c, knowledge_feedback: 'nope' }))).toMatch(/knowledge_feedback must be an array/)
    expect(failuresOf((c) => { c.campaigns[0].checks[0].values = 'nope'; return c })).toMatch(/values must be an array/)
  })

  it('rejects non-array manual_gates without throwing', () => {
    expect(failuresOf((c) => ({ ...c, manual_gates: {} }))).toMatch(/manual_gates must be an array/)
  })

  it('rejects duplicate manual gates for one campaign', () => {
    const contract = validContract({
      scenarios: [{
        id: 'scenario-01', title: 'Verify the API response', priority: 'P0', risk_refs: [riskId],
        route: 'api', steps: [{ action: 'Call the endpoint', expected: 'The response matches the contract' }],
        matrix: [], iterates: [], rawText: 'Route: api',
      }],
      manualGates: { api: typedGate('api-qa') },
    })
    contract.manual_gates.push(structuredClone(contract.manual_gates[0]))

    expect(validateExecutionContract(contract).failures.join('\n'))
      .toMatch(/duplicates manual gate for campaign/)
  })

  it('rejects consumer-owned closure state in the planner contract', () => {
    const contract = validContract({
      fixturesRequired: false,
      scenarios: [{
        id: 'scenario-01', title: 'Inspect the exported package', priority: 'P0', risk_refs: [riskId],
        route: 'manual', steps: [{ action: 'Inspect the package', expected: 'Metadata is present' }],
        matrix: [], iterates: [], rawText: 'Route: manual',
      }],
      manualGates: { manual: typedGate('release-qa') },
    })
    contract.manual_gates[0].closure = {
      submission: {
        fields: { operator: 'qa', captured_at: '2026-08-02T10:00:00Z', result: 'pass' },
        artifacts: [{ id: 'observable', kind: 'screenshot', artifact_ref: 'artifact://observable' }],
        assertions: [{ name: 'observable_matches', result: 'pass' }],
        redaction_proofs: [{ field: 'credentials', verified: true, artifact_ref: 'artifact://redaction' }],
      },
    }

    expect(validateExecutionContract(contract).failures.join('\n'))
      .toMatch(/closure is consumer-owned/)
  })

  it('binds typed scope to route', () => {
    const contract = validContract({
      fixturesRequired: false,
      scenarios: [{
        id: 'scenario-01', title: 'Inspect the API payload', priority: 'P0', risk_refs: [riskId],
        route: 'api', steps: [{ action: 'Call API', expected: 'Payload is captured' }],
        matrix: [], iterates: [], rawText: 'Route: api',
      }],
      manualGates: { api: typedGate('api-qa', 'general') },
    })

    expect(validateExecutionContract(contract).failures.join('\n'))
      .toMatch(/scope "general" does not match route "api"/)
  })

  it('validates id_migrations row shape when present', () => {
    expect(failuresOf((c) => ({ ...c, id_migrations: [{ from_id: '', to_id: 'campaign_deadbeef', kind: 'campaign', reason: 'r' }] })))
      .toMatch(/id_migrations\[0\]: from_id is required/)
    expect(failuresOf((c) => ({ ...c, id_migrations: [{ from_id: 'campaign_aaaaaaaa', to_id: 'campaign_deadbeef', kind: 'nonsense', reason: 'r' }] })))
      .toMatch(/id_migrations\[0\]: kind must be one of campaign\/check/)
    expect(failuresOf((c) => ({ ...c, id_migrations: 'nope' }))).toMatch(/id_migrations must be an array/)
  })
})
