// BCIN-8194 regression: the run that shipped 23 execution units `route: browser`, nine of
// them on surfaces no browser can reach.
//
// The shapes below are the run's own, read from
// `output/qa-plan-orchestrator/BCIN-8194/runs/20260724T084616Z-bd9fc994/qa_execution_contract.json`
// and its `objects_to_create.json`. They are TRANSCRIBED rather than loaded, on purpose:
// that tree is a developer-local run output (the same reason coverageContractRealPlanSmoke
// reads committed fixtures instead of `output/`), the run is finalized and must not be
// re-emitted, and what needs pinning here is the SHAPE — a fixture used across three
// platforms, with no `execution_route` on any row — not those particular bytes.
//
// The load-bearing detail is that one fixture, `DSH_SnapshotCapable`, backs Library,
// Android AND iOS campaigns. It is why a fixture row cannot carry the route, and why the
// pre-fix chain (`fixtureRow.execution_route || 'browser'`) could only ever produce one
// answer for all three.
import { describe, it, expect } from 'vitest'
import { buildExecutionContract } from '../../lib/execution/executionContractBuilder.mjs'
import { validateExecutionContract } from '../../lib/execution/executionContractSchema.mjs'
import { riskVectorSemanticId } from '../../lib/risk/semanticId.mjs'

const FEATURE = 'BCIN-8194'

// One risk per scenario, each naming ITS OWN coordinate. That matters: master selection is
// evidence-driven, and a risk's `coordinates` feed the "changed behavior's authoring/trigger
// surface" rule. Giving every risk a Library coordinate would silently drag the mixed
// campaign's master back to Library and hide the very case this file exists to pin.
const risk = (priority, transition, coordinates) => ({
  kind: 'state-transition',
  priority,
  oracle: 'the subscription list shows Snapshot as the type',
  source_refs: [`jira_issue_${FEATURE}.md#ac6`],
  preconditions: ['snapshot subscriptions exist in the list'],
  transitions: [transition],
  boundaries: [],
  coordinates,
  change_ids: ['CHG-1'],
  evidence_status: 'available',
})
const RISKS = [
  risk('P0', 'subscription-list-opened', ['Library-Subscription/consumption']),
  risk('P1', 'subscription-created', ['Library-Subscription/authoring']),
  risk('P1', 'subscription-authored-on-android', ['Android-Subscription/authoring']),
  risk('P1', 'subscription-listed-on-android', ['Android-Subscription/consumption']),
  risk('P2', 'subscription-authored-on-ios', ['iOS-Subscription/authoring']),
]
const riskIds = RISKS.map(riskVectorSemanticId)
const mobileGateSchema = {
  evidence_schema_version: '3.0.0',
  schema_id: 'bcin-8194-mobile',
  route_id: 'bcin-8194-mobile-route',
  scope: 'mobile',
  summary: 'Device evidence required to close this mobile campaign gate.',
  required_fields: [
    { name: 'operator', type: 'string', required: true },
    { name: 'captured_at', type: 'string', required: true, format: 'date-time' },
    { name: 'result', type: 'string', required: true, enum: ['pass', 'fail', 'blocked'] },
  ],
  required_artifacts: [{ id: 'observable', kind: 'screenshot', required: true, artifact_ref_required: true, redaction_profile: 'strict' }],
  required_assertions: [{ name: 'observable_matches', evaluator: 'manual', required: true }],
  redaction_rules: [{ field: 'credentials', action: 'redact', proof_required: true }],
}

// Every row the run actually classified — and, exactly as on disk, not one of them carries
// an `execution_route`.
const FIXTURES = ['DSH_SnapshotCapable', 'RPT_Subscribable', 'DOC_Subscribable'].map((name) => ({
  name, object_type: 'dashboard', scenarios: [], covers_iterates: [],
}))

const scenario = (id, title, priority, riskIndex, matrix) => ({
  id,
  title,
  priority,
  risk_refs: [riskIds[riskIndex]],
  steps: [{ action: 'Open the subscription list', expected: 'Every snapshot subscription reads Snapshot' }],
  matrix,
  iterates: [],
  rawText: 'From Common Setup CS-4',
})

const at = (surface, mode) => [{ surface, mode }]

// The run's real coordinate spread: 11 Library, 6 Android, 3 iOS masters.
const SCENARIOS = [
  scenario('scenario-01', 'Library list shows Snapshot', 'P0', 0, at('Library-Subscription', 'consumption')),
  scenario('scenario-02', 'Library authoring keeps Snapshot', 'P1', 1, at('Library-Subscription', 'authoring')),
  scenario('scenario-03', 'Android authoring keeps Snapshot', 'P1', 1, at('Android-Subscription', 'authoring')),
  scenario('scenario-04', 'Android list shows Snapshot', 'P1', 1, at('Android-Subscription', 'consumption')),
  scenario('scenario-05', 'iOS authoring keeps Snapshot', 'P2', 2, at('iOS-Subscription', 'authoring')),
  // The mixed-platform campaign — the run's CMP-8. Android master, Library canary.
  scenario('scenario-06', 'Android list with a Library cross-check', 'P1', 1, [
    { surface: 'Android-Subscription', mode: 'consumption' },
    { surface: 'Library-Subscription', mode: 'consumption' },
  ]),
]

const contract = () => buildExecutionContract({
  featureId: FEATURE,
  planSha256: 'b'.repeat(64),
  scenarios: SCENARIOS,
  riskVectors: RISKS.map((r, i) => ({ ...r, id: riskIds[i] })),
  fixtures: FIXTURES,
  // The run had none of these either — no evidence-named coordinates for the mobile legs.
  evidenceNamedCoordinates: [],
  manualGates: {
    mobile: {
      owner: 'mobile-qa',
      evidence_instructions: 'Capture the device build, observable screenshot, and redaction proof.',
      evidence_schema: mobileGateSchema,
    },
  },
})

const bySurface = (campaigns, platform) => campaigns.filter(
  (c) => c.master.surface.startsWith(`${platform}-`),
)

describe('BCIN-8194 — mobile campaigns no longer route to browser', () => {
  it('routes every Android and iOS master to mobile, and every Library master to browser', () => {
    const { campaigns } = contract()
    expect(bySurface(campaigns, 'Android').map((c) => c.route)).toEqual(['mobile', 'mobile', 'mobile'])
    expect(bySurface(campaigns, 'iOS').map((c) => c.route)).toEqual(['mobile'])
    expect(bySurface(campaigns, 'Library').every((c) => c.route === 'browser')).toBe(true)
    // The defect in one line: nothing is browser-routed that is not on a browser.
    expect(campaigns.filter((c) => c.route === 'browser' && !c.master.surface.startsWith('Library-')))
      .toEqual([])
  })

  it('freezes the mobile campaigns manual_required instead of leaving them pending', () => {
    const { campaigns } = contract()
    for (const campaign of [...bySurface(campaigns, 'Android'), ...bySurface(campaigns, 'iOS')]) {
      expect(campaign.status).toBe('manual_required')
    }
    for (const campaign of bySurface(campaigns, 'Library')) {
      expect(campaign.status).toBe('pending')
    }
  })

  it('follows the master on the mixed-platform campaign, keeping the Library leg as a canary', () => {
    const { campaigns } = contract()
    const mixed = campaigns.find((c) => c.scenario_titles.includes('Android list with a Library cross-check'))
    expect(mixed.master.surface).toBe('Android-Subscription')
    expect(mixed.route).toBe('mobile')
    expect(mixed.canaries.map((c) => c.surface)).toEqual(['Library-Subscription'])
  })

  it('emits a manual gate per mobile campaign and validates clean', () => {
    const built = contract()
    const gatedIds = built.manual_gates.map((g) => g.campaign_id).sort()
    const mobileIds = built.campaigns.filter((c) => c.route === 'mobile').map((c) => c.id).sort()
    expect(gatedIds).toEqual(mobileIds)
    expect(validateExecutionContract(built)).toEqual({ ok: true, failures: [] })
  })

  it('rejects duplicate typed schema and route identities across gates', () => {
    const built = contract()
    built.manual_gates[1].evidence_schema.schema_id = built.manual_gates[0].evidence_schema.schema_id
    built.manual_gates[1].evidence_schema.route_id = built.manual_gates[0].evidence_schema.route_id
    const failures = validateExecutionContract(built).failures.join('\n')

    expect(failures).toMatch(/duplicate evidence_schema.schema_id/)
    expect(failures).toMatch(/duplicate evidence_schema.route_id/)
  })

  it('fails the contract when the mobile gate has no named owner — the loud version of the defect', () => {
    // Without `manualGates.mobile` the builder emits null owner/evidence_schema, and a P0/P1
    // gated campaign with no named human is rejected. That is the intended replacement for
    // the old silence: a plan carrying P1 mobile work must say who closes it, up front,
    // rather than discovering it after a 16-hour run as two gate waivers.
    const ungated = buildExecutionContract({
      featureId: FEATURE,
      planSha256: 'b'.repeat(64),
      scenarios: SCENARIOS,
      riskVectors: RISKS.map((r, i) => ({ ...r, id: riskIds[i] })),
      fixtures: FIXTURES,
      evidenceNamedCoordinates: [],
    })
    const { ok, failures } = validateExecutionContract(ungated)
    expect(ok).toBe(false)
    expect(failures.join('\n')).toMatch(/requires an explicit gate owner and evidence schema/)
  })

  it('would have caught the shipped contract: browser route on an Android master', () => {
    // The exact frozen shape, reconstructed — this is what raised zero failures before.
    const shipped = contract()
    for (const campaign of shipped.campaigns) {
      if (campaign.route === 'mobile') { campaign.route = 'browser'; campaign.status = 'pending' }
    }
    shipped.manual_gates = []
    const { ok, failures } = validateExecutionContract(shipped)
    expect(ok).toBe(false)
    expect(failures.join('\n')).toMatch(/master surface "Android-Subscription" is a mobile coordinate/)
  })
})
