// Task 6 Step 1 (plan-constraints "Execution contract, scheduling, and run
// accounting"): the pure qa_execution_contract.json builder. Asserts stable
// semantic IDs under reordered inputs, an id_migrations row after a real
// semantic change, evidence-first master selection with recorded
// selected/rejected reasons, P0/P1-first ordering, state-compatible grouping,
// exact reset contracts, explicit route-specific manual gates, mandatory-canary
// master_pass unlock, zero empty actions/oracles, approved deferred_coverage[]
// pass-through, and deterministic sanitized feedback probes (typed capture
// instructions ONLY — no inferred facts).
import { describe, it, expect } from 'vitest'
import { buildExecutionContract } from '../../lib/execution/executionContractBuilder.mjs'
import { riskVectorSemanticId } from '../../lib/risk/semanticId.mjs'

const FEATURE = 'BCIN-9100'

const RISK_SORT = {
  kind: 'state-transition',
  priority: 'P0',
  oracle: 'grid rows re-sort by the saved hierarchical definition',
  source_refs: [`jira_issue_${FEATURE}.md#outline`],
  preconditions: ['report-open', 'outline-enabled'],
  transitions: ['sort-definition-saved'],
  boundaries: [],
  coordinates: ['Library-Report/authoring'],
  change_ids: ['CHG-7'],
  evidence_status: 'available',
}
const RISK_MEMBERSHIP = {
  kind: 'option-membership',
  priority: 'P2',
  oracle: 'dropdown lists only sortable attributes',
  source_refs: [`jira_issue_${FEATURE}.md#dropdown`],
  preconditions: ['report-open'],
  transitions: ['dropdown-opened'],
  boundaries: [],
  coordinates: ['Library-Report/authoring'],
  change_ids: [],
  evidence_status: 'available',
}
const sortRiskId = riskVectorSemanticId(RISK_SORT)
const membershipRiskId = riskVectorSemanticId(RISK_MEMBERSHIP)
const withIds = (rows) => rows.map((row) => ({ ...row, id: riskVectorSemanticId(row) }))

const scenario = (over = {}) => ({
  id: 'scenario-01',
  title: 'Toggle hierarchical sort and apply',
  category: 'Core Functional Flows',
  subcategory: '',
  priority: 'P2',
  steps: [{ action: 'Toggle the hierarchical checkbox and apply', expected: 'Grid rows re-sort by the saved definition' }],
  matrix: [{ surface: 'Library-Report', mode: 'authoring' }],
  iterates: [],
  rawText: '',
  ...over,
})

const baseInputs = (over = {}) => ({
  featureId: FEATURE,
  planSha256: 'a'.repeat(64),
  scenarios: [scenario({ risk_refs: [sortRiskId], rawText: 'From Common Setup CS-su-p2-3' })],
  riskVectors: withIds([RISK_SORT]),
  evidenceNamedCoordinates: ['Library-Report'],
  ...over,
})

describe('buildExecutionContract — envelope', () => {
  it('emits the distinct version fields, feature id, and plan sha', () => {
    const contract = buildExecutionContract(baseInputs())
    expect(contract.execution_contract_schema_version).toBe(4)
    expect(contract.browser_coverage_contract_version).toBe(3)
    expect(contract.feature_id).toBe(FEATURE)
    expect(contract.plan_sha256).toBe('a'.repeat(64))
    expect(contract.manual_gates).toEqual([])
    expect(contract.deferred_coverage).toEqual([])
  })
})

describe('buildExecutionContract — typed dependency binding', () => {
  it('binds a scenario whose only prerequisite is a typed account', () => {
    const title = 'Admin REST rejects an invalid subscription definition'
    const contract = buildExecutionContract(baseInputs({
      fixturesRequired: true,
      scenarios: [scenario({ title, route: 'api', matrix: [], risk_refs: [sortRiskId] })],
      prerequisites: [{ name: 'AUTH_AdminRest_Valid', kind: 'account', scenarios: [title] }],
    }))

    expect(contract.campaigns[0].fixture).toBeNull()
    expect(contract.campaigns[0].dependency_binding).toEqual({
      status: 'bound',
      prerequisites: [{ name: 'AUTH_AdminRest_Valid', kind: 'account' }],
      reason: 'typed prerequisite references resolve for every scenario',
    })
  })
})

describe('buildExecutionContract — stable semantic ids', () => {
  const multiInputs = () => baseInputs({
    scenarios: [
      scenario({ risk_refs: [sortRiskId], rawText: 'From Common Setup CS-su-p2-3' }),
      scenario({ id: 'scenario-02', title: 'Open the sortable-attribute dropdown', risk_refs: [membershipRiskId], steps: [{ action: 'Open the sort dropdown', expected: 'Dropdown lists only sortable attributes' }] }),
    ],
    riskVectors: withIds([RISK_SORT, RISK_MEMBERSHIP]),
    fixtures: [
      { name: 'RPT_HierQuarterRegionEmployee', scenarios: ['Toggle hierarchical sort and apply'], feasibility: { status: 'unverified' }, capability: 'author-hierarchy-fixture' },
      { name: 'RPT_FlatGrid', scenarios: ['Open the sortable-attribute dropdown'], feasibility: { status: 'unverified' }, capability: 'author-flat-grid' },
    ],
  })

  it('produces a byte-identical contract when every input array is reordered', () => {
    const forward = buildExecutionContract(multiInputs())
    const inputs = multiInputs()
    const reversed = buildExecutionContract({
      ...inputs,
      scenarios: [...inputs.scenarios].reverse(),
      riskVectors: [...inputs.riskVectors].reverse(),
      fixtures: [...inputs.fixtures].reverse(),
      evidenceNamedCoordinates: [...inputs.evidenceNamedCoordinates].reverse(),
    })
    expect(reversed).toEqual(forward)
  })

  it('mints prefix-typed ids for campaigns, checks, and probes', () => {
    const contract = buildExecutionContract(multiInputs())
    for (const campaign of contract.campaigns) {
      expect(campaign.id).toMatch(/^campaign_[0-9a-f]{8}$/)
      for (const check of campaign.checks) expect(check.id).toMatch(/^check_[0-9a-f]{8}$/)
    }
    for (const probe of contract.knowledge_feedback) expect(probe.probe_id).toMatch(/^probe_[0-9a-f]{8}$/)
  })
})

describe('buildExecutionContract — id migrations', () => {
  it('records an id_migrations row when a check oracle changes kind (real semantic change)', () => {
    const previous = buildExecutionContract(baseInputs({
      scenarios: [scenario({ risk_refs: [sortRiskId], steps: [{ action: 'Toggle the hierarchical checkbox and apply', expected: 'Row appears in the grid' }] })],
    }))
    const next = buildExecutionContract({ ...baseInputs({
      scenarios: [scenario({ risk_refs: [sortRiskId], steps: [{ action: 'Toggle the hierarchical checkbox and apply', expected: 'Saved sort order persists after reopen' }] })],
    }), previous })
    const previousCheckId = previous.campaigns[0].checks[0].id
    const nextCheckId = next.campaigns[0].checks[0].id
    expect(nextCheckId).not.toBe(previousCheckId)
    expect(next.id_migrations).toContainEqual(expect.objectContaining({ from_id: previousCheckId, to_id: nextCheckId, kind: 'check' }))
  })

  it('records a campaign migration when the campaign identity (route) changes for the same scenarios', () => {
    const previous = buildExecutionContract(baseInputs())
    const next = buildExecutionContract({ ...baseInputs({ scenarios: [scenario({ risk_refs: [sortRiskId], route: 'api', rawText: 'From Common Setup CS-su-p2-3' })] }), previous })
    expect(next.campaigns[0].id).not.toBe(previous.campaigns[0].id)
    expect(next.id_migrations).toContainEqual(expect.objectContaining({ from_id: previous.campaigns[0].id, to_id: next.campaigns[0].id, kind: 'campaign' }))
  })

  it('mints zero migration rows for a pure reorder (no semantic change)', () => {
    const previous = buildExecutionContract(baseInputs())
    const next = buildExecutionContract({ ...baseInputs(), previous })
    expect(next.id_migrations).toEqual([])
  })
})

describe('buildExecutionContract — master selection', () => {
  const twoSurfaceScenario = () => scenario({
    risk_refs: [sortRiskId],
    matrix: [
      { surface: 'Library-Dashboard', mode: 'consumption' },
      { surface: 'Library-Report', mode: 'authoring' },
    ],
  })

  it('selects the evidence-named surface first and records rejected coordinates with reasons', () => {
    const contract = buildExecutionContract(baseInputs({ scenarios: [twoSurfaceScenario()] }))
    const { master } = contract.campaigns[0]
    expect(master.surface).toBe('Library-Report')
    expect(master.mode).toBe('authoring')
    expect(master.selection_reason).toMatch(/evidence-named surface/)
    expect(master.rejected_coordinates).toContainEqual(
      expect.objectContaining({ surface: 'Library-Dashboard', reason: expect.stringMatching(/not an evidence-named surface/) }),
    )
  })

  it("falls back to the changed behavior's authoring/trigger surface when nothing is evidence-named", () => {
    const contract = buildExecutionContract(baseInputs({ scenarios: [twoSurfaceScenario()], evidenceNamedCoordinates: [] }))
    const { master } = contract.campaigns[0]
    expect(master.surface).toBe('Library-Report')
    expect(master.selection_reason).toMatch(/changed behavior/)
  })

  // `Zeta`/`Alpha` are deliberately signal-free surfaces — the point is a tie with nothing
  // to break it but lexical order. They are also, deliberately, not real platforms, so the
  // route has to be declared: since BCIN-8194 an undeclared route is inferred from the
  // master's platform and an unregistered one throws rather than defaulting to browser.
  it('breaks a signal-free tie lexically and says so', () => {
    const contract = buildExecutionContract(baseInputs({
      scenarios: [scenario({ route: 'browser', matrix: [{ surface: 'Zeta', mode: 'authoring' }, { surface: 'Alpha', mode: 'authoring' }] })],
      riskVectors: [],
      evidenceNamedCoordinates: [],
    }))
    const { master } = contract.campaigns[0]
    expect(master.surface).toBe('Alpha')
    expect(master.rejected_coordinates).toContainEqual(
      expect.objectContaining({ surface: 'Zeta', reason: expect.stringMatching(/lexical/i) }),
    )
  })

  it('represents an explicit API route with no Applies-to coordinate as a non-UI execution target', () => {
    const contract = buildExecutionContract(baseInputs({
      scenarios: [scenario({
        route: 'api',
        matrix: [],
        risk_refs: [sortRiskId],
        rawText: 'Route: api',
      })],
      fixturesRequired: false,
    }))

    expect(contract.campaigns[0].master).toBeNull()
    expect(contract.campaigns[0].execution_target).toEqual({
      kind: 'route',
      route: 'api',
      selection_reason: 'explicit scenario route with no Applies-to coordinate',
      rejected_coordinates: [],
    })
  })
})

describe('buildExecutionContract — ordering, grouping, and state contracts', () => {
  it('orders P0/P1 campaigns before P2/P3 and assigns display ordinals after ordering', () => {
    const contract = buildExecutionContract(baseInputs({
      scenarios: [
        scenario({ id: 'scenario-02', title: 'Open the sortable-attribute dropdown', risk_refs: [membershipRiskId], steps: [{ action: 'Open the sort dropdown', expected: 'Dropdown lists only sortable attributes' }] }),
        scenario({ risk_refs: [sortRiskId], rawText: 'From Common Setup CS-su-p2-3' }),
      ],
      riskVectors: withIds([RISK_SORT, RISK_MEMBERSHIP]),
    }))
    expect(contract.campaigns.map((c) => c.priority)).toEqual(['P0', 'P2'])
    expect(contract.campaigns.map((c) => c.display_id)).toEqual(['CMP-1', 'CMP-2'])
  })

  it('groups state-compatible read-only checks into one campaign and isolates state mutators', () => {
    const readOnlyA = scenario({ id: 'scenario-02', title: 'Dropdown lists sortable attributes', risk_refs: [membershipRiskId], steps: [{ action: 'Open the sort dropdown', expected: 'Dropdown lists only sortable attributes' }] })
    const readOnlyB = scenario({ id: 'scenario-03', title: 'Dropdown excludes hidden attributes', risk_refs: [membershipRiskId], steps: [{ action: 'Open the sort dropdown with hidden attributes present', expected: 'Hidden attributes are absent from the dropdown' }] })
    const mutating = scenario({ risk_refs: [sortRiskId], rawText: 'From Common Setup CS-su-p2-3' })
    const contract = buildExecutionContract(baseInputs({
      scenarios: [readOnlyA, mutating, readOnlyB],
      riskVectors: withIds([RISK_SORT, RISK_MEMBERSHIP]),
    }))
    expect(contract.campaigns).toHaveLength(2)
    const grouped = contract.campaigns.find((c) => c.priority === 'P2')
    expect(grouped.checks).toHaveLength(2)
    expect(grouped.scenario_titles).toEqual(['Dropdown excludes hidden attributes', 'Dropdown lists sortable attributes'])
  })

  it('emits exact reset contracts: mutators carry restore evidence, read-only campaigns are idempotent', () => {
    const contract = buildExecutionContract(baseInputs({
      scenarios: [
        scenario({ risk_refs: [sortRiskId], rawText: 'From Common Setup CS-su-p2-3' }),
        scenario({ id: 'scenario-02', title: 'Dropdown lists sortable attributes', risk_refs: [membershipRiskId], steps: [{ action: 'Open the sort dropdown', expected: 'Dropdown lists only sortable attributes' }] }),
      ],
      riskVectors: withIds([RISK_SORT, RISK_MEMBERSHIP]),
    }))
    const mutator = contract.campaigns.find((c) => c.priority === 'P0')
    expect(mutator.required_initial_state).toEqual(['outline-enabled', 'report-open'])
    expect(mutator.state_mutations).toEqual(['sort-definition-saved'])
    expect(mutator.idempotent).toBe(false)
    expect(mutator.must_run_in_order).toBe(true)
    expect(mutator.setup_ref).toBe('CS-su-p2-3')
    expect(mutator.reset_strategy).toEqual({ kind: 'restore_fixture', evidence_ref: 'setup/CS-su-p2-3' })
    const readOnly = contract.campaigns.find((c) => c.priority === 'P2')
    expect(readOnly.idempotent).toBe(true)
    expect(readOnly.state_mutations).toEqual([])
    expect(readOnly.reset_strategy).toEqual({ kind: 'none', evidence_ref: null })
  })

  it('falls back to scenario-anchored reset evidence when a mutator has no Common Setup backreference', () => {
    const contract = buildExecutionContract(baseInputs({
      scenarios: [
        scenario({ id: 'scenario-07', risk_refs: [sortRiskId], rawText: 'Sign in and open an existing report already in edit mode' }),
      ],
    }))
    const mutator = contract.campaigns[0]
    expect(mutator.idempotent).toBe(false)
    expect(mutator.setup_ref).toBeNull()
    expect(mutator.reset_strategy).toEqual({ kind: 'restore_fixture', evidence_ref: 'scenario/scenario-07#precondition' })
  })

  it('models a cross-surface journey as ordered multi-leg campaigns, never substituting masters', () => {
    const legA = scenario({ risk_refs: [sortRiskId], matrix: [{ surface: 'Developer-Report', mode: 'authoring' }], route: 'workstation_native_editor' })
    const legB = scenario({
      id: 'scenario-02',
      title: 'Saved sort persists into Library consumption',
      depends_on: 'Toggle hierarchical sort and apply',
      risk_refs: [sortRiskId],
      matrix: [{ surface: 'Library-Report', mode: 'consumption' }],
      steps: [{ action: 'Open the report in Library', expected: 'Saved sort order persists' }],
    })
    const contract = buildExecutionContract(baseInputs({ scenarios: [legB, legA], evidenceNamedCoordinates: [] }))
    expect(contract.campaigns).toHaveLength(2)
    const [first, second] = contract.campaigns
    expect(first.scenario_titles).toEqual(['Toggle hierarchical sort and apply'])
    expect(second.scenario_titles).toEqual(['Saved sort persists into Library consumption'])
    expect(second.depends_on).toEqual([first.id])
    expect(first.must_run_in_order).toBe(true)
    expect(second.must_run_in_order).toBe(true)
    expect(first.master.surface).toBe('Developer-Report')
    expect(second.master.surface).toBe('Library-Report')
  })
})

describe('buildExecutionContract — canaries, gates, checks', () => {
  const typedGateTemplate = {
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

  it('emits mandatory master_pass canaries for P0/P1 and budget canaries for P2/P3', () => {
    const p0 = buildExecutionContract(baseInputs({
      scenarios: [scenario({ risk_refs: [sortRiskId], matrix: [{ surface: 'Library-Report', mode: 'authoring' }, { surface: 'Library-Dashboard', mode: 'consumption' }] })],
    }))
    expect(p0.campaigns[0].canaries).toEqual([
      { surface: 'Library-Dashboard', mode: 'consumption', kind: 'mandatory', unlock_when: 'master_pass' },
    ])
    const p2 = buildExecutionContract(baseInputs({
      scenarios: [scenario({ risk_refs: [membershipRiskId], matrix: [{ surface: 'Library-Report', mode: 'authoring' }, { surface: 'Library-Dashboard', mode: 'consumption' }] })],
      riskVectors: withIds([RISK_MEMBERSHIP]),
    }))
    expect(p2.campaigns[0].canaries[0]).toMatchObject({ kind: 'budget', unlock_when: 'master_pass' })
  })

  it('emits an explicit route-specific manual gate carrying owner and evidence schema', () => {
    const contract = buildExecutionContract(baseInputs({
      scenarios: [scenario({ risk_refs: [sortRiskId], route: 'manual' })],
      manualGates: { manual: { owner: 'qa-lead', evidence_schema: 'result_status+relative_result_ref' } },
    }))
    const campaign = contract.campaigns[0]
    expect(campaign.route).toBe('manual')
    expect(campaign.status).toBe('manual_required')
    expect(contract.manual_gates).toEqual([
      {
        campaign_id: campaign.id,
        route: 'manual',
        owner: 'qa-lead',
        evidence_schema: 'result_status+relative_result_ref',
        reason: expect.stringMatching(/manual/),
      },
    ])
  })

  it('materializes a route-level typed template per campaign and preserves readable instructions', () => {
    const contract = buildExecutionContract(baseInputs({
      scenarios: [scenario({ risk_refs: [sortRiskId], route: 'manual' })],
      manualGates: {
        manual: {
          owner: 'qa-lead',
          evidence_instructions: 'Capture the scenario observable and operator timestamp.',
          evidence_schema: typedGateTemplate,
        },
      },
    }))
    const [gate] = contract.manual_gates

    expect(gate.evidence_instructions).toBe('Capture the scenario observable and operator timestamp.')
    expect(gate.evidence_schema.schema_id).toBe(`manual-evidence-v3-${gate.campaign_id}`)
    expect(gate.evidence_schema.route_id).toBe(`manual-route-${gate.campaign_id}`)
  })

  it('preserves missing typed template IDs so contract validation can reject them', () => {
    const malformed = { ...typedGateTemplate, schema_id: {}, route_id: 42 }
    const contract = buildExecutionContract(baseInputs({
      scenarios: [scenario({ risk_refs: [sortRiskId], route: 'manual' })],
      manualGates: {
        manual: {
          owner: 'qa-lead',
          evidence_instructions: 'Capture the scenario observable and operator timestamp.',
          evidence_schema: malformed,
        },
      },
    }))

    expect(contract.manual_gates[0].evidence_schema.schema_id).toEqual({})
    expect(contract.manual_gates[0].evidence_schema.route_id).toBe(42)
  })

  it('never emits a check with an empty action or oracle (setup-only steps are not checks)', () => {
    const contract = buildExecutionContract(baseInputs({
      scenarios: [scenario({
        risk_refs: [sortRiskId],
        steps: [
          { action: 'Open the report from Common Setup CS-su-p2-3', expected: '' },
          { action: 'Toggle the hierarchical checkbox and apply', expected: 'Grid rows re-sort by the saved definition' },
        ],
      })],
    }))
    expect(contract.campaigns[0].checks).toHaveLength(1)
    for (const check of contract.campaigns.flatMap((c) => c.checks)) {
      expect(check.action.trim()).not.toBe('')
      expect(check.oracle.trim()).not.toBe('')
      expect(check.action_kind.trim()).not.toBe('')
      expect(check.oracle_kind.trim()).not.toBe('')
    }
  })

  it('converts Iterates lines with the first-value-executed projection', () => {
    const contract = buildExecutionContract(baseInputs({
      scenarios: [scenario({ risk_refs: [sortRiskId], iterates: [{ dimension: 'metric-data-type', values: ['Integer', 'Long', 'Decimal'] }] })],
    }))
    expect(contract.campaigns[0].checks[0].values).toEqual([
      { dimension: 'metric-data-type', executed: 'Integer', claims: ['Long', 'Decimal'] },
    ])
  })

  it('keeps the check id stable when only equivalence claims change (executed value is identity)', () => {
    const executedOnly = buildExecutionContract(baseInputs({
      scenarios: [scenario({ risk_refs: [sortRiskId], iterates: [{ dimension: 'metric-data-type', values: ['Integer', 'Long'] }] })],
    }))
    const moreClaims = buildExecutionContract(baseInputs({
      scenarios: [scenario({ risk_refs: [sortRiskId], iterates: [{ dimension: 'metric-data-type', values: ['Integer', 'Long', 'Decimal'] }] })],
    }))
    expect(moreClaims.campaigns[0].checks[0].id).toBe(executedOnly.campaigns[0].checks[0].id)
  })
})

describe('buildExecutionContract — observable representative substitution', () => {
  it('executes the eligible representative while retaining the declared value as an equivalence claim', () => {
    const contract = buildExecutionContract(baseInputs({
      scenarios: [scenario({
        risk_refs: [sortRiskId],
        rawText: 'From Common Setup CS-su-p2-3',
        iterates: [{ dimension: 'metric-data-type', values: ['HTML', 'Text'] }],
      })],
      observableSubstitutions: { 'metric-data-type': { HTML: 'Text' } },
    }))
    expect(contract.campaigns[0].checks[0].values).toEqual([{
      dimension: 'metric-data-type', executed: 'Text', claims: ['HTML'],
    }])
  })

  it('routes an impossible observable dimension to an explicit manual gate', () => {
    const contract = buildExecutionContract(baseInputs({
      scenarios: [scenario({
        risk_refs: [sortRiskId],
        iterates: [{ dimension: 'metric-data-type', values: ['HTML'] }],
      })],
      observableEscalations: { 'metric-data-type': { route: 'manual', reason: 'no authorable value' } },
      manualGates: { manual: { owner: 'qa-architect', evidence_schema: 'manual-observation-v1' } },
    }))
    expect(contract.campaigns[0]).toMatchObject({ route: 'manual', status: 'manual_required' })
    expect(contract.manual_gates[0]).toMatchObject({ owner: 'qa-architect', evidence_schema: 'manual-observation-v1' })
  })
})

describe('buildExecutionContract — deferred coverage and feedback probes', () => {
  it('passes approved deferred_coverage rows through verbatim', () => {
    const deferral = { risk_id: membershipRiskId, estimated_cost: '2 units', reason: 'budget trim', approval_role: 'qa-architect', approved_by: 'reviewer-a' }
    const contract = buildExecutionContract(baseInputs({ deferredCoverage: [deferral] }))
    expect(contract.deferred_coverage).toEqual([deferral])
  })

  it('emits deterministic sanitized feedback probes as typed capture instructions only', () => {
    const fixtures = [
      {
        name: 'RPT_HierQuarterRegionEmployee',
        scenarios: ['Toggle hierarchical sort and apply'],
        feasibility: { status: 'unverified' },
        capability: 'author-hierarchy-fixture',
        evidence_request: ['relative_result_ref', 'auth_token', 'surface', 'raw_http_body', 'route', 'result_status'],
      },
      { name: 'RPT_Verified', scenarios: [], feasibility: { status: 'verified', evidence_refs: ['CHG-7'] } },
    ]
    const contract = buildExecutionContract(baseInputs({ fixtures }))
    expect(contract.knowledge_feedback).toHaveLength(1)
    const [probe] = contract.knowledge_feedback
    expect(probe.display_id).toBe('FB-1')
    expect(probe.fixture).toBe('RPT_HierQuarterRegionEmployee')
    expect(probe.capability).toBe('author-hierarchy-fixture')
    // Sanitized: non-allowlisted fields dropped, canonical allowlist order kept.
    expect(probe.evidence_required).toEqual(['surface', 'route', 'status', 'result_ref'])
    expect(probe.targets).toEqual(['strategy-object-inventory', 'strategy-knowledge'])
    // Typed capture instruction ONLY — no inferred facts ride along.
    expect(Object.keys(probe).sort()).toEqual(['capability', 'display_id', 'evidence_required', 'fixture', 'probe_id', 'targets'])
    // Deterministic under fixture reorder.
    const reordered = buildExecutionContract(baseInputs({ fixtures: [...fixtures].reverse() }))
    expect(reordered.knowledge_feedback).toEqual(contract.knowledge_feedback)
  })
})

// --- Fix round 1 / Finding 2: fan-out depends_on -----------------------------
// Two scenarios depending on the SAME target used to admit only the first one
// found in input order into a chain; the second silently lost its ordering
// (depends_on: []). Every non-chained dependent must now get its own campaign
// carrying depends_on -> the shared predecessor's campaign id, and the whole
// partition must be deterministic under scenario reorder.
describe('buildExecutionContract — fan-out dependents', () => {
  const legA = scenario({ risk_refs: [sortRiskId], matrix: [{ surface: 'Developer-Report', mode: 'authoring' }], route: 'workstation_native_editor' })
  const dependentB1 = scenario({
    id: 'scenario-02',
    title: 'Saved sort persists into Library consumption',
    depends_on: 'Toggle hierarchical sort and apply',
    risk_refs: [sortRiskId],
    matrix: [{ surface: 'Library-Report', mode: 'consumption' }],
    steps: [{ action: 'Open the report in Library', expected: 'Saved sort order persists' }],
  })
  const dependentB2 = scenario({
    id: 'scenario-03',
    title: 'Saved sort persists into Dashboard consumption',
    depends_on: 'Toggle hierarchical sort and apply',
    risk_refs: [sortRiskId],
    matrix: [{ surface: 'Library-Dashboard', mode: 'consumption' }],
    steps: [{ action: 'Open the dashboard in Library', expected: 'Saved sort order still persists' }],
  })

  it('gives every non-chained dependent its own campaign, each carrying depends_on to the shared predecessor', () => {
    const contract = buildExecutionContract(baseInputs({ scenarios: [legA, dependentB1, dependentB2], evidenceNamedCoordinates: [] }))
    expect(contract.campaigns).toHaveLength(3)
    const head = contract.campaigns.find((c) => c.scenario_titles[0] === 'Toggle hierarchical sort and apply')
    const dep1 = contract.campaigns.find((c) => c.scenario_titles[0] === dependentB1.title)
    const dep2 = contract.campaigns.find((c) => c.scenario_titles[0] === dependentB2.title)
    expect(head).toBeTruthy()
    expect(dep1.depends_on).toEqual([head.id])
    expect(dep2.depends_on).toEqual([head.id])
    expect(dep1.must_run_in_order).toBe(true)
    expect(dep2.must_run_in_order).toBe(true)
  })

  it('produces a byte-identical contract regardless of scenario input order (reorder determinism)', () => {
    const forward = buildExecutionContract(baseInputs({ scenarios: [legA, dependentB1, dependentB2], evidenceNamedCoordinates: [] }))
    const reversed = buildExecutionContract(baseInputs({ scenarios: [dependentB2, dependentB1, legA], evidenceNamedCoordinates: [] }))
    expect(reversed).toEqual(forward)
  })
})

// --- Fix round 1 / Finding 1(b): fixture_binding discriminator ---------------
describe('buildExecutionContract — fixture_binding discriminator', () => {
  const fixtureRow = { name: 'RPT_ADV_SORT', kind: 'strategy_object', scenarios: ['Toggle hierarchical sort and apply'] }

  it('marks a campaign bound when a fixture resolves to its scenario', () => {
    const contract = buildExecutionContract(baseInputs({ fixtures: [fixtureRow], fixturesRequired: true }))
    expect(contract.campaigns[0].fixture).toBe('RPT_ADV_SORT')
    expect(contract.campaigns[0].fixture_binding).toBe('bound')
  })

  it('marks none_required when the plan genuinely needs no fixtures', () => {
    const contract = buildExecutionContract(baseInputs({ fixtures: [], fixturesRequired: false }))
    expect(contract.campaigns[0].fixture).toBeNull()
    expect(contract.campaigns[0].fixture_binding).toBe('none_required')
  })

  it('ignores erroneous strategy-object rows for a Form-B plan', () => {
    const contract = buildExecutionContract(baseInputs({
      fixtures: [fixtureRow],
      fixturesRequired: false,
      dependencyClassification: 'available',
      scenarioDependencies: [{
        scenario: 'Toggle hierarchical sort and apply',
        status: 'none_required',
        prerequisites: [],
      }],
    }))
    expect(contract.campaigns[0].fixture).toBeNull()
    expect(contract.campaigns[0].fixture_binding).toBe('none_required')
    expect(contract.knowledge_feedback).toEqual([])
  })

  it('marks unbound (fail-closed) when fixtures are declared plan-wide but this scenario has no resolved match', () => {
    const contract = buildExecutionContract(baseInputs({ fixtures: [], fixturesRequired: true }))
    expect(contract.campaigns[0].fixture_binding).toBe('unbound')
  })

  it('defaults to none_required when fixturesRequired is omitted (pure-builder callers unrelated to fixtures)', () => {
    const contract = buildExecutionContract(baseInputs())
    expect(contract.campaigns[0].fixture_binding).toBe('none_required')
  })
})
