import { describe, expect, it } from 'vitest'
import { verifyBcin8194Snapshot } from '../../verification/bcin8194ExitChecks.mjs'
import { normalizedRequestHash, uxClaimLines } from '../../verification/bcin8194ExitSnapshot.mjs'

const hash = 'a'.repeat(64)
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

const passingSnapshot = () => ({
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
    stages: [{
      stage: 'phase1', attempts: [{ attempt: 1, duration_ms: 100, timing_source: 'cost' }],
    }],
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

describe('verifyBcin8194Snapshot', () => {
  it('normalizes one terminal newline and scopes UX citations to claim blocks', () => {
    expect(normalizedRequestHash('hello\r\n')).toBe('2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824')
    expect(uxClaimLines(`
# UX evidence

The Email Notification toggle is hidden without privilege. Source: \`frame-1.png\`.

| claim | source |
| --- | --- |
| Snapshot remains available | frame-2.png |

_no trigger gestures visible in supplied frames_
`)).toEqual([
      'The Email Notification toggle is hidden without privilege. Source: `frame-1.png`.',
      '| Snapshot remains available | frame-2.png |',
    ])
  })

  it('accepts a complete normal-lane BCIN-8194 exit snapshot', () => {
    const result = verifyBcin8194Snapshot(passingSnapshot())
    expect(result.failures).toEqual([])
    expect(result.checks.map((check) => check.id)).toContain('ux-citations')
  })

  it('preserves all 13 legacy checks while adding durable round-2 exit checks', () => {
    const legacy = [
      'request-hash', 'normal-mode', 'local-ux', 'ux-citations', 'wiki-decisions',
      'sibling-disabled', 'report-links', 'phase-params', 'codex-models', 'github-risk',
      'artifact-lineage', 'feature-coverage', 'safe-rendering',
    ]
    const ids = verifyBcin8194Snapshot(passingSnapshot()).checks.map((row) => row.id)
    expect(ids).toEqual(expect.arrayContaining(legacy))
    expect(ids).toEqual(expect.arrayContaining([
      'finalized-run', 'phase7-gate-errors', 'manual-gates', 'phase1-models', 'timing-provenance',
    ]))
  })

  it('fails a measured stage attempt with no explicit timing source', () => {
    const snapshot = passingSnapshot()
    snapshot.report.stages[0].attempts[0].timing_source = null
    expect(verifyBcin8194Snapshot(snapshot).failures.map((row) => row.id)).toContain('timing-provenance')
  })

  it('fails a completed Phase 1 receipt-backed call that projects no model source', () => {
    const snapshot = passingSnapshot()
    snapshot.report.llm_calls[0].model_source = null
    expect(verifyBcin8194Snapshot(snapshot).failures.map((row) => row.id)).toContain('phase1-models')
  })

  it('fails when a Phase 7 owner/schema promotion error survives anywhere in trace or report', () => {
    const traceSnapshot = passingSnapshot()
    traceSnapshot.trace.push({
      kind: 'step', stage: 'phase7', status: 'failed', name: 'phase_halt',
      reason: 'phase-7 refuses promotion: manual_gates[0] requires an explicit gate owner and evidence schema',
    })
    const reportSnapshot = passingSnapshot()
    reportSnapshot.report.errors = { failed_stages: [{
      stage: 'phase7',
      error: 'execution contract failed: manual_gates[0] requires an explicit gate owner and evidence schema',
    }] }
    expect(verifyBcin8194Snapshot(traceSnapshot).failures.map((row) => row.id)).toContain('phase7-gate-errors')
    expect(verifyBcin8194Snapshot(reportSnapshot).failures.map((row) => row.id)).toContain('phase7-gate-errors')
  })

  it('fails both missing and invalid required manual gates', () => {
    const missing = passingSnapshot()
    missing.executionContract.manual_gates = []
    const invalid = passingSnapshot()
    invalid.executionContract.manual_gates[0] = {
      ...invalid.executionContract.manual_gates[0], owner: '', evidence_schema: {},
    }
    expect(verifyBcin8194Snapshot(missing).failures.map((row) => row.id)).toContain('manual-gates')
    expect(verifyBcin8194Snapshot(invalid).failures.map((row) => row.id)).toContain('manual-gates')
  })

  it('requires the final report to be finalized with pass and zero completeness violations', () => {
    const snapshot = passingSnapshot()
    snapshot.report = {
      ...snapshot.report,
      run: { status: 'in_progress' },
      completeness: { verdict: 'fail', evaluated: true, violations: ['missing output'] },
    }
    expect(verifyBcin8194Snapshot(snapshot).failures.map((row) => row.id)).toContain('finalized-run')
  })

  it('reports independent failures instead of stopping at the first defect', () => {
    const snapshot = passingSnapshot()
    const result = verifyBcin8194Snapshot({
      ...snapshot,
      requestHash: 'wrong',
      task: { drafting_mode: 'exhaustive', provisional: [{ kind: 'figma-pending' }] },
      figmaClaims: ['| Toggle behavior | no citation |'],
      manifestNames: ['.orch-phase0_5-ux-access-probe-manifest.json'],
      siblingManifest: { outcome: 'used', selected: [{}], artifacts: [{}] },
      siblingXmindPaths: ['context/sibling/plan.xmind'],
      finalPlan: 'Email toggle.',
      activeContentTexts: ['<script>alert(1)</script>'],
    })
    expect(result.failures.map((failure) => failure.id)).toEqual(expect.arrayContaining([
      'request-hash', 'normal-mode', 'local-ux', 'ux-citations', 'sibling-disabled',
      'feature-coverage', 'safe-rendering',
    ]))
  })

  it('fails trace/report truth when phases, models, links, risk changes, or lineage disagree', () => {
    const snapshot = passingSnapshot()
    const result = verifyBcin8194Snapshot({
      ...snapshot,
      report: {
        invocations: [{ stage: 'phase1', params: { executing_phase: 'phase0' } }],
        llm_calls: [{ runtime: 'codex', model: { value: 'sonnet', measurable: true }, model_source: 'declared', output_path: '/run/missing.md' }],
        artifacts: [{ path: '/run/missing.md', present: true, bytes: 3, sha256: hash }],
      },
      reportArtifacts: [{ path: '/run/missing.md', exists: false, bytes: null, sha256: null }],
      github: { changeIds: ['PR-1#change-1'], riskChangeIds: [], dispositionChangeIds: [], contractFailures: ['bad oracle'] },
      artifactLookup: '| jira | `context/jira_issue_BCIN-8194.md` | untraced | untraced |',
    })
    expect(result.failures.map((failure) => failure.id)).toEqual(expect.arrayContaining([
      'report-links', 'phase-params', 'codex-models', 'github-risk', 'artifact-lineage',
    ]))
  })

  it('fails report gates when the final run report is absent instead of passing vacuously', () => {
    const snapshot = passingSnapshot()
    const result = verifyBcin8194Snapshot({
      ...snapshot,
      report: {},
      reportArtifacts: [],
    })
    expect(result.failures.map((failure) => failure.id)).toEqual(expect.arrayContaining([
      'report-links', 'phase-params', 'codex-models',
    ]))
  })

  it('excludes rejected review-round archives from the material lineage gate', () => {
    const snapshot = passingSnapshot()
    const result = verifyBcin8194Snapshot({
      ...snapshot,
      trace: [
        ...snapshot.trace,
        {
          kind: 'io', stage: 'phase5a', direction: 'out', present: true,
          path: '/run/drafts/qa_plan_phase5a_r1.md.rejected-20260803_065218Z',
        },
      ],
    }, { only: 'artifact-lineage' })
    expect(result.failures).toEqual([])
  })

  it('accepts historical artifact hashes when links still resolve and phase0 has no prior state', () => {
    const snapshot = passingSnapshot()
    const result = verifyBcin8194Snapshot({
      ...snapshot,
      report: {
        invocations: [
          { stage: 'phase0', params: { executing_phase: 'phase0' } },
          ...snapshot.report.invocations,
        ],
        llm_calls: [{
          runtime: null,
          model: { value: 'gpt-5.6-terra', measurable: true },
          model_source: 'dispatch_receipt',
          output_path: '/run/phase1.md',
        }],
        artifacts: [{ path: '/run/phase1.md', present: true, bytes: 1, sha256: 'b'.repeat(64) }],
      },
    })
    expect(result.failures.map((failure) => failure.id)).not.toEqual(expect.arrayContaining([
      'report-links', 'phase-params', 'codex-models',
    ]))
  })
})
