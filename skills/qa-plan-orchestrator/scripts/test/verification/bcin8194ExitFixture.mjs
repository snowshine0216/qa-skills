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
    llm_calls: [{ stage: 'phase1', lifecycle: 'completed', runtime: 'codex', model: { value: 'gpt-5.6-terra', measurable: true }, model_source: 'parent_attested_runtime', output_path: '/run/phase1.md' }],
    artifacts: [{ path: '/run/phase1.md', present: true, bytes: 3, sha256: hash }],
  },
  executionContract: executionContract(),
  reportArtifacts: [{ path: '/run/phase1.md', exists: true, bytes: 3, sha256: hash }],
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
