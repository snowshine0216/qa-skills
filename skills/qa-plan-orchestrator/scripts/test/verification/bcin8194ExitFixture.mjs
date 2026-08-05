export const hash = 'a'.repeat(64)
const requiredRequestHash = '76013ad1008b32850900b72fd4cf24c986eff4e8beaa86c6cf5ccd37fabf0783'
const frames = Array.from({ length: 12 }, (_, index) => ({
  filename: `frame-${index + 1}.png`, bytes: index + 10, sha256: hash,
}))

const typedGateSchema = () => ({
  evidence_schema_version: '3.0.0',
  schema_id: 'bcin-8194-exit-mobile-campaign_3f802ed1',
  route_id: 'bcin-8194-exit-mobile-route-campaign_3f802ed1',
  scope: 'mobile',
  summary: 'Device evidence required to close this mobile gate.',
  required_fields: [
    { name: 'operator', type: 'string', required: true },
    { name: 'captured_at', type: 'string', required: true, format: 'date-time' },
    { name: 'result', type: 'string', required: true, enum: ['pass', 'fail', 'blocked'] },
  ],
  required_artifacts: [{
    id: 'device_capture', kind: 'screenshot', required: true,
    artifact_ref_required: true, redaction_profile: 'strict',
  }],
  required_assertions: [{ name: 'device_state_matches_oracle', evaluator: 'manual', required: true }],
  redaction_rules: [{ field: 'credentials', action: 'redact', proof_required: true }],
})

const executionContract = () => ({
  campaigns: [{
    id: 'campaign_3f802ed1', display_id: 'CMP-1', route: 'mobile', status: 'manual_required',
  }],
  manual_gates: [{
    campaign_id: 'campaign_3f802ed1', route: 'mobile', owner: 'qa@example.com',
    evidence_instructions: 'Capture the mobile result and attach its redacted screenshot.',
    evidence_schema: typedGateSchema(),
  }],
})

export const passingSnapshot = () => ({
  requestHash: requiredRequestHash,
  task: { drafting_mode: 'legacy', provisional: [] },
  frameManifest: { source: { kind: 'provided_local' }, frames },
  copiedFrames: frames,
  figmaClaims: frames.slice(0, 2).map((frame) => `| Toggle behavior | ${frame.filename} |`),
  trace: [
    { kind: 'step', stage: 'phase0_5', name: 'ux_evidence_provided_local', status: 'ok', reason: 'provided_local_frames: 12 hash-verified PNG(s)' },
    { kind: 'io', stage: 'phase1', direction: 'out', path: 'context/jira_issue_BCIN-8194.md', present: true },
    { kind: 'io', stage: 'phase4a', direction: 'in', path: 'context/jira_issue_BCIN-8194.md', present: true },
  ],
  manifestNames: ['.orch-phase1-manifest.json'],
  run: {
    wiki_retrieval_decisions: [
      { slug: 'capability-matrix-microstrategy-web-history-list-subscript-44e7bd64', disposition: 'selected' },
      { slug: 'snapshot-subscription-email-delivery-facade-and-qa-plan-validator-gates-BCIN-8194', disposition: 'selected' },
      { slug: 'context-menu-multi-selection-state-isolation-for-unselected-mosaic-models-BCIN-8729', disposition: 'rejected' },
    ],
  },
  report: {
    run: { status: 'finalized' },
    completeness: { verdict: 'pass', evaluated: true, violations: [] },
    stages: [{ stage: 'phase1', attempts: [{ attempt: 1, duration_ms: 100, timing_source: 'cost' }] }],
    invocations: [{ stage: 'phase1', params: { executing_phase: 'phase1', state_phase_before_entry: 'phase_0_runtime_setup' } }],
    llm_calls: [{
      stage: 'phase1', lifecycle: 'completed', runtime: 'codex', call_id: 'phase1::1::jira',
      model: { value: 'gpt-5.6-terra', measurable: true }, model_source: 'dispatch_receipt', runtime: 'codex',
      receipt_required: true, receipt_status: 'validated', output_path: '/run/phase1.md',
    }],
    artifacts: [{ path: '/run/phase1.md', present: true, bytes: 3, sha256: hash }],
  },
  executionContract: executionContract(),
  reportArtifacts: [{ path: '/run/phase1.md', exists: true, bytes: 3, sha256: hash }],
    receiptProtocolCallIds: ['phase1::1::jira'],
    receiptProtocolInspectionFailures: [],
  github: { changeIds: ['PR-1#change-1'], riskChangeIds: ['PR-1#change-1'], dispositionChangeIds: [], contractFailures: [] },
  artifactLookup: '| jira | `context/jira_issue_BCIN-8194.md` | Phase 1 | Phase 4a | trace I/O |',
  siblingManifest: { outcome: 'disabled', selected: [], artifacts: [] },
  siblingXmindPaths: [],
  finalPlan: `
Library web, Workstation, BI Web, Android, and mobile Apple iOS each verify their own localization string and privilege check.
When email notifications are disabled or suppressed, the subscription still delivers the snapshot to History List.
For privilege combinations without the required privileges, the email toggle is absent and is not offered.
Android and iOS mobile clients enforce the minimum server version gate.
The admin REST layer persists the flag and the I-Server delivery engine delivers the snapshot without email.
`,
  activeContentTexts: ['# safe markdown'],
})

const gateFailure = 'manual_gates[0] requires an explicit gate owner and evidence schema'

export const hardeningFailureCases = [
  {
    name: 'fails a Phase 7 error nested in report stage attempts',
    checkId: 'phase7-gate-errors',
    snapshot: () => {
      const value = passingSnapshot()
      value.report.stages.push({ stage: 'phase7', attempts: [{ attempt: 1, error: gateFailure }] })
      return value
    },
  },
  {
    name: 'fails a Phase 7 error nested in report error occurrences',
    checkId: 'phase7-gate-errors',
    snapshot: () => {
      const value = passingSnapshot()
      value.report.errors = { steps_by_path: [{ occurrences: [{ stage: 'phase7', error: gateFailure }] }] }
      return value
    },
  },
  {
    name: 'fails a typed gate missing schema and route identities',
    checkId: 'manual-gates',
    snapshot: () => {
      const value = passingSnapshot()
      const schema = value.executionContract.manual_gates[0].evidence_schema
      value.executionContract.manual_gates[0].evidence_schema = {
        ...schema, schema_id: undefined, route_id: undefined,
      }
      return value
    },
  },
  {
    name: 'fails a gated campaign and manual gate whose binding IDs are both missing',
    checkId: 'manual-gates',
    snapshot: () => {
      const value = passingSnapshot()
      delete value.executionContract.campaigns[0].id
      delete value.executionContract.manual_gates[0].campaign_id
      return value
    },
  },
  {
    name: 'fails parent-attested Phase 1 model provenance',
    checkId: 'phase1-models',
    snapshot: () => {
      const value = passingSnapshot()
      value.report.llm_calls[0].model_source = 'parent_attested_runtime'
      return value
    },
  },
  {
    name: 'fails unavailable timing provenance',
    checkId: 'timing-provenance',
    snapshot: () => {
      const value = passingSnapshot()
      value.report.stages[0].attempts[0].timing_source = 'unavailable'
      return value
    },
  },
]
