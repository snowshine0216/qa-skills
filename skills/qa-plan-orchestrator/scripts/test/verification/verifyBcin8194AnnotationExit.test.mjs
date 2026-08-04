import { describe, expect, it } from 'vitest'
import { verifyBcin8194Snapshot } from '../../verification/bcin8194ExitChecks.mjs'
import { normalizedRequestHash, uxClaimLines } from '../../verification/bcin8194ExitSnapshot.mjs'
import { hardeningFailureCases, hash, passingSnapshot } from './bcin8194ExitFixture.mjs'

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

  it('does not classify local-capture provenance as a UX claim', () => {
    expect(uxClaimLines(`
# Capture provenance

Source route: approved hash-bound local snapshots. No Figma session or browser was opened for this capture.
`)).toEqual([])
  })

  it('accepts a complete normal-lane BCIN-8194 exit snapshot', () => {
    const result = verifyBcin8194Snapshot(passingSnapshot())
    expect(result.failures).toEqual([])
    expect(result.checks.map((check) => check.id)).toContain('ux-citations')
  })

  it.each(hardeningFailureCases)('$name', ({ checkId, snapshot }) => {
    expect(verifyBcin8194Snapshot(snapshot()).failures.map((row) => row.id)).toContain(checkId)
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
      'attempt-ceiling',
    ]))
  })

  it('fails a run that overrides the five-attempt ceiling or records a later fresh spawn', () => {
    const overridden = passingSnapshot()
    overridden.report.invocations[0].params.env = { FQPO_PHASE_MAX_ATTEMPTS: '8' }
    const exceeded = passingSnapshot()
    exceeded.report.stages[0].attempts.push({ attempt: 6, duration_ms: 100, timing_source: 'cost' })

    expect(verifyBcin8194Snapshot(overridden).failures.map((row) => row.id)).toContain('attempt-ceiling')
    expect(verifyBcin8194Snapshot(exceeded).failures.map((row) => row.id)).toContain('attempt-ceiling')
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

  it('reconciles a material artifact through its latest trace relocation', () => {
    const snapshot = passingSnapshot()
    const result = verifyBcin8194Snapshot({
      ...snapshot,
      trace: [
        ...snapshot.trace,
        { kind: 'io', stage: 'phase1', direction: 'out', present: true, path: '/run/context/removed.patch' },
        {
          kind: 'io', stage: 'phase1', direction: 'out', present: false,
          path: '/run/context/removed.patch', relocated_to: '/run/context/index.md',
        },
      ],
      artifactLookup: `${snapshot.artifactLookup}\n| index | \`context/index.md\` | Phase 1 |`,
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
