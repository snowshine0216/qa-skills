import { createHash } from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import * as fs from 'node:fs'
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS, SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { buildLiveProgress } from '../../lib/execution-control/liveProgress.mjs'
import { persistLiveProgress, readLiveProgress } from '../../lib/execution-control/liveProgressRepository.mjs'
import { readExplorationRiskArtifact } from '../../lib/run-reporting/findingsSummaryArtifact.mjs'
import { readVersionedExecutionState } from '../../lib/execution-control/versionAdapters.mjs'
import { blockerId } from '../../lib/execution-control/scopedAdmission.mjs'

const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const RAW_PLAN = `Raw plan
- Category
    - Subcategory
        - Scenario
            - Requires fixture capabilities: column-axis
            - Open the report
                - It renders
`

const rawPolicyRun = (manifest, preparation = {}) => {
  const runDir = mkdtempSync(join(tmpdir(), 'live-raw-policy-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'raw-run', scenarios: [] }))
  writeFileSync(join(runDir, 'run.json'), '{}')
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), RAW_PLAN)
  writeFileSync(join(runDir, 'context', 'execution_policy_preparation.json'), JSON.stringify({
    schema_version: 'qbt-execution-policy-preparation/v2', run_id: 'raw-run', mode: 'enforce',
    status: 'preparing', source_plan_sha256: sha(RAW_PLAN), ...preparation,
  }))
  if (manifest) writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest))
  return runDir
}

describe('live progress', () => {
  it('invalidates live snapshot on status-only Stage 8 transition', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'live-behavioral-status-'))
    const finding = { schema_version: 'qbt-behavioral-finding/v1', fingerprint: 'a'.repeat(64),
      source: 'assertion', oracle: { description: 'Save persists', source_ref: 'spec.md#save' },
      expected_behavior: 'Save persists', observed_behavior: 'Save reset',
      reproduction_steps: ['Save', 'Reopen'], confirmation: 'candidate', occurrences: 1,
      scope: { environment_build: 'build-17', account: 'mstr1', prerequisite_ids: [] },
      claimed_scope: { environment_build: 'build-17', account: 'mstr1', prerequisite_ids: [] },
      sources: [{ candidate_source: 'assertion', result_path: 'scenarios/s1/result.json',
        evidence_refs: ['scenarios/s1/after.png'], execution: { run_id: 'r', unit_kind: 'scenario',
          unit_id: 's1', generation: 1, source_fingerprint: 'b'.repeat(64) } }] }
    const store = `${JSON.stringify(finding)}\n`
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'r', scenarios: [] }))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'r' }))
    writeFileSync(join(runDir, 'behavioral_findings.jsonl'), store)
    writeFileSync(join(runDir, 'defect_candidates_triage.json'), JSON.stringify({ behavioral_triage: {
      status: 'succeeded', store_sha256: sha(store), store_cursor: 1, failures: [] } }))
    const before = await persistLiveProgress(runDir)

    writeFileSync(join(runDir, 'defect_candidates_triage.json'), JSON.stringify({ behavioral_triage: {
      status: 'failed', store_sha256: sha(store), store_cursor: 1,
      failures: [{ code: 'BEHAVIORAL_TRIAGE_FAILED' }] } }))
    const after = readLiveProgress(runDir)
    const stale = await readExplorationRiskArtifact(runDir)

    expect(before.behavioral_findings).toMatchObject({ availability: 'available',
      counts: expect.objectContaining({ candidate: 1 }) })
    expect(after.behavioral_findings).toMatchObject({ availability: 'partial', counts: null,
      records: [] })
    expect(after.source_versions.behavioral_triage.digest)
      .not.toBe(before.source_versions.behavioral_triage.digest)
    expect(stale).toMatchObject({ availability: 'partial',
      errors: [expect.objectContaining({ kind: 'stale_projection' })] })
  })

  it('projects unresolved raw policy admission as reason-specific needs-attention status', () => {
    const policyAdmission = { state: 'needs_attention', reason: 'bindings_unresolved',
      plan_digest: 'plan-sha', affected_unit_ids: ['U-A'],
      raw_capabilities: [{ source_scenario_id: 'scenario-01', token: 'column-axis', op: '=' }],
      next_action: 'supply_typed_bindings' }
    const progress = buildLiveProgress({ now: '2026-09-23T00:00:00.000Z', runId: 'raw-run',
      policyMode: 'enforce', policyAdmission, version: 2,
      manifest: { source_scenarios: [], execution_units: [] }, checkJournals: {} })

    expect(progress).toMatchObject({ control_state: 'needs_attention', policy_admission: policyAdmission,
      next_action: { action: 'supply_typed_bindings', blocker_id: null,
        reason: 'bindings_unresolved' } })
  })

  it('derives reason-specific raw admission actions from source and mapping authority', () => {
    const v2 = { coverage_contract_version: 2, source_scenarios: [{ id: 'scenario-01' }],
      execution_units: [{ id: 'U-A', source_scenario_id: 'scenario-01',
        surface: 'Library-Report', kind: 'browser' }] }
    expect(readLiveProgress(rawPolicyRun(v2)).policy_admission).toMatchObject({
      reason: 'bindings_unresolved', next_action: 'supply_typed_bindings', affected_unit_ids: ['U-A'] })
    expect(readLiveProgress(rawPolicyRun({ ...v2, coverage_contract_version: 3 })).policy_admission)
      .toMatchObject({ reason: 'mapping_unsupported', next_action: 'obtain_supported_mapping' })
    expect(readLiveProgress(rawPolicyRun({ ...v2, execution_units: [{ ...v2.execution_units[0],
      surface: null }] })).policy_admission)
      .toMatchObject({ reason: 'mapping_unsupported', next_action: 'obtain_supported_mapping' })
    expect(readLiveProgress(rawPolicyRun({ ...v2, execution_units: [v2.execution_units[0],
      { ...v2.execution_units[0] }] })).policy_admission)
      .toMatchObject({ reason: 'mapping_unsupported', next_action: 'obtain_supported_mapping' })
    expect(readLiveProgress(rawPolicyRun(v2, { source_plan_sha256: 'stale' })).policy_admission)
      .toMatchObject({ reason: 'source_changed', next_action: 'restart_with_current_plan' })
    expect(readLiveProgress(rawPolicyRun(v2, {
      schema_version: 'qbt-execution-policy-preparation/v1', source_plan_sha256: undefined,
    })).policy_admission).toMatchObject({ reason: 'source_unverifiable',
      next_action: 'restart_with_current_plan' })
  })

  it('shows the latest unresolved reprobe request as the open blocker action', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'live-progress-request-'))
    const scope = { environment_build: 'env@1', surface: 'library', capability_id: 'C' }
    const id = blockerId({ runId: 'r', scope, prerequisiteId: 'C', resetEpoch: 'r1' })
    mkdirSync(join(runDir, 'control'), { recursive: true })
    mkdirSync(join(runDir, 'context', 'execution-policy-prepared'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'r', scenarios: [] }))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'r' }))
    const manifest = { coverage_contract_version: 3,
      execution_units: [{ unit_id: 'A' }, { unit_id: 'B' }, { unit_id: 'D' }] }
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest))
    writeFileSync(join(runDir, 'coverage_v3_unit_journal.json'), JSON.stringify({ events: [] }))
    const manifestDigest = sha(JSON.stringify(manifest)), planDigest = manifestDigest
    const policy = JSON.stringify({ schema_version: 'qbt-execution-policy/v1', run_id: 'r',
      mode: 'enforce', plan_digest: planDigest, manifest_digest: manifestDigest })
    const bindings = JSON.stringify({ schema_version: 'qbt-prerequisite-bindings/v1',
      plan_digest: planDigest, manifest_digest: manifestDigest, bindings: [] })
    const policyPath = join(runDir, 'context', 'execution-policy-prepared', 'policy.json')
    const bindingsPath = join(runDir, 'context', 'execution-policy-prepared', 'bindings.json')
    writeFileSync(policyPath, policy)
    writeFileSync(bindingsPath, bindings)
    writeFileSync(join(runDir, 'context', 'execution_policy_commit.json'), JSON.stringify({
      schema_version: 'qbt-execution-policy-commit/v1', status: 'committed',
      publication_source: 'operator', policy_path: policyPath, bindings_path: bindingsPath,
      policy_digest: sha(policy), bindings_digest: sha(bindings),
    }))
    const failure = { run_id: 'r', unit_id: 'A', observation_kind: 'prerequisite_failure',
      evidence_refs: ['evidence/a.json'], blocker_candidate: { prerequisite_id: 'C', scope,
        reset_epoch: 'r1', derived_hold_ids: ['A', 'B'] } }
    const request = (requestId, requestScope = scope, resetEpoch = 'r1') => ({ type: 'blocker_resolution_requested',
      blocker_id: id, request_id: requestId, scope: requestScope, reset_epoch: resetEpoch })
    const resolved = (requestId, resolutionScope = scope, resetEpoch = 'r1') => ({ type: 'blocker_resolved',
      blocker_id: id, request_id: requestId, scope: resolutionScope,
      reset_epoch: resetEpoch, successful: true })
    const writeEvents = (events) => writeFileSync(join(runDir, 'control', 'events.jsonl'),
      `${events.map(JSON.stringify).join('\n')}\n`)
    writeEvents([failure, request('A1'), resolved('A1'), request('A2')])

    const open = readLiveProgress(runDir, { now: '2026-09-22T12:10:00.000Z' })
    expect(open.control_state).toBe('paused_blocker')
    expect(open.blockers[0]).toMatchObject({ blocker_id: id, state: 'reprobe_requested',
      next_action: 'run_reprobe' })
    expect(open.next_action).toMatchObject({ blocker_id: id, action: 'run_reprobe' })

    const foreignScope = { ...scope, capability_id: 'foreign' }
    writeEvents([failure, request('A1'), resolved('A1'),
      request('A2', foreignScope), resolved('A2', foreignScope)])
    expect(readLiveProgress(runDir).blockers[0]).toMatchObject({
      state: 'reprobe_requested', next_action: 'run_reprobe' })
    writeEvents([failure, request('A1'), resolved('A1'),
      request('A2', scope, 'r2'), resolved('A2', scope, 'r2')])
    expect(readLiveProgress(runDir).blockers[0]).toMatchObject({
      state: 'reprobe_requested', next_action: 'run_reprobe' })
    writeEvents([failure, request('A1'), resolved('A1'), request('A2'), resolved('A2')])
    expect(readLiveProgress(runDir).blockers[0]).toMatchObject({ state: 'resolved',
      next_action: 'continue' })
  })

  it('renders pending v3 journal truth and a stale resultless actor without false pass', () => {
    const now = '2026-09-22T12:10:00.000Z'
    const progress = buildLiveProgress({ now, runId: 'r1', policyMode: 'enforce', version: 3,
      manifest: { coverage_contract_version: 3, units: [{ unit_id: 'A' }, { unit_id: 'B' }] },
      journal: { events: [{ unit_id: 'A', status: 'running' }] },
      observations: [{ unit_id: 'A', observation_kind: 'progress', summary: 'Opened fixture', observed_at: '2026-09-22T12:04:00.000Z' }],
      blockers: [{ blocker_id: 'b1', state: 'confirmed', prerequisite_id: 'C', derived_hold_ids: ['B'] }],
      ticks: [{ observed_at: '2026-09-22T12:09:50.000Z' }], task: { status: 'pass' } })
    expect(progress.coverage.units.status_counts).toMatchObject({ running: 1, pending: 1 })
    expect(progress.coverage.units.held_unattempted).toBe(1)
    expect(progress.control_state).toBe('paused_blocker')
    expect(progress.liveness.child.status).toBe('stale')
    expect(progress.cost.amount).toBeNull()
  })

  it('preserves authoritative v3 initial states until the unit journal changes them', () => {
    const execution = readVersionedExecutionState({
      version: 3,
      manifest: { execution_units: [
        { unit_id: 'manual', initial_status: 'manual_required' },
        { unit_id: 'unsupported', initial_status: 'unsupported' },
        { unit_id: 'canary', initial_status: 'conditional' },
      ] },
      journal: { events: [] },
    })

    expect(execution.unit_counts).toMatchObject({ manual_required: 1, unsupported: 1, conditional: 1 })
    expect(execution.unit_counts.pending).toBeUndefined()
  })

  it('keeps checks unavailable for v3 without a check journal while retaining v1 and v2 semantics', () => {
    const v3Input = { version: 3,
      manifest: { execution_units: [{ unit_id: 'U3', check_ids: ['C3'] }] },
      journal: { events: [] } }
    const v3 = readVersionedExecutionState(v3Input)
    const progress = buildLiveProgress({ ...v3Input, now: '2026-09-22T12:00:00.000Z',
      runId: 'v3-check-authority' })
    const v2 = readVersionedExecutionState({ version: 2,
      manifest: { execution_units: [{ id: 'U2' }], checks: [{ check_id: 'C2', unit_id: 'U2' }] },
      checkJournals: { U2: [{ check_id: 'C2', status: 'pass' }] } })
    const v1 = readVersionedExecutionState({ version: 1, task: { scenarios: [] } })

    expect(v3.checks).toBeNull()
    expect(v3.check_counts).toBeNull()
    expect(progress.coverage.checks).toEqual({ total: null, status_counts: null,
      held_attempted: null, held_unattempted: null })
    expect(v2.check_counts).toEqual({ pass: 1 })
    expect(v1.checks).toBeNull()
    expect(v1.check_counts).toBeNull()
  })

  it('derives v2 unit and check state from manifest-owned check journals', () => {
    const execution = readVersionedExecutionState({
      version: 2,
      manifest: {
        source_scenarios: [{ id: 'S1' }],
        execution_units: [
          { id: 'U1', kind: 'browser' },
          { id: 'U2', kind: 'unsupported', initial_status: 'unsupported' },
        ],
        checks: [{ check_id: 'C1', unit_id: 'U1' }, { check_id: 'C2', unit_id: 'U1' }],
      },
      checkJournals: { U1: [{ check_id: 'C1', status: 'pass' }] },
    })

    expect(execution.check_counts).toMatchObject({ pass: 1, pending: 1 })
    expect(execution.unit_counts).toMatchObject({ pending: 1, unsupported: 1 })
    expect(execution.scenarios).toHaveLength(1)
  })

  it('keeps held attempted and unattempted coverage separate and binds the top open blocker', () => {
    const progress = buildLiveProgress({
      now: '2026-09-22T12:10:00.000Z', runId: 'r1', policyMode: 'enforce', version: 3,
      manifest: { execution_units: [
        { unit_id: 'attempted', initial_status: 'running' },
        { unit_id: 'unattempted', initial_status: 'pending' },
      ] },
      journal: { events: [] },
      blockers: [
        { blocker_id: 'resolved', state: 'resolved', derived_hold_ids: ['attempted'] },
        { blocker_id: 'open', state: 'confirmed', prerequisite_id: 'fixture-C', derived_hold_ids: ['attempted', 'unattempted'], next_action: 'repair_fixture' },
      ],
    })

    expect(progress.coverage.units).toMatchObject({ held_attempted: 1, held_unattempted: 1 })
    expect(progress.next_action).toMatchObject({ blocker_id: 'open', action: 'repair_fixture' })
    const observed = buildLiveProgress({
      now: '2026-09-22T12:10:00.000Z', runId: 'r1', policyMode: 'observe', version: 3,
      manifest: { execution_units: [{ unit_id: 'unattempted', initial_status: 'pending' }] },
      journal: { events: [] }, blockers: [{ blocker_id: 'open', state: 'confirmed', derived_hold_ids: ['unattempted'] }],
    })
    expect(observed.control_state).toBe('running')
    expect(observed.coverage.units.held_unattempted).toBe(0)
  })

  it('surfaces corrupt required sources and retains source identity and optional live inputs', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'live-progress-'))
    mkdirSync(join(runDir, 'control'), { recursive: true })
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'r1', scenarios: [] }))
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), '{broken')
    writeFileSync(join(runDir, 'control', 'events.jsonl'), `${JSON.stringify({ observation_kind: 'progress', observed_at: '2026-09-22T12:00:00.000Z' })}\n`)
    writeFileSync(join(runDir, 'findings.jsonl'), `${JSON.stringify({ finding_id: 'F1', state: 'confirmed' })}\n`)
    writeFileSync(join(runDir, 'context', 'lane_account_selection.json'), JSON.stringify({ mode: 'parallel', effective_lane_count: 2 }))
    writeFileSync(join(runDir, 'run_usage.json'), JSON.stringify({ coverage_status: 'partial', totals: { duration_ms: 2400, usd_estimate: 1.25 } }))

    const progress = readLiveProgress(runDir, { now: '2026-09-22T12:10:00.000Z' })

    expect(progress.control_state).toBe('needs_attention')
    expect(['running', 'paused_blocker', 'paused_budget', 'needs_attention', 'completed', 'completed_partial'])
      .toContain(progress.control_state)
    expect(progress.coverage.units.total).toBeNull()
    expect(progress.input_errors[0]).toMatchObject({ source: 'coverage_execution_manifest.json', kind: 'corrupt' })
    expect(progress.source_versions.manifest).toMatchObject({ path: 'coverage_execution_manifest.json' })
    expect(progress.source_versions.manifest.digest).toMatch(/^[a-f0-9]{64}$/)
    expect(progress.findings).toEqual({ summary: null, confirmed: [], candidates: [] })
    expect(progress.lanes).toMatchObject({ mode: 'parallel', effective_lane_count: 2 })
    expect(progress.time).toMatchObject({ active_seconds: 2.4, provenance: 'partial' })
    expect(progress.cost).toMatchObject({ amount: 1.25, provenance: 'partial' })
  })

  it('reads v2 check journals and folds exact blocker resolutions without task projection guesses', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'live-progress-v2-'))
    mkdirSync(join(runDir, 'control'), { recursive: true })
    mkdirSync(join(runDir, 'scenarios', 'U1'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'r2', scenarios: [{ id: 'U1', status: 'pending' }] }))
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({
      coverage_contract_version: 2, source_scenarios: [{ id: 'S1' }],
      execution_units: [{ id: 'U1', kind: 'browser', source_scenario_id: 'S1' }],
      checks: [{ check_id: 'C1', unit_id: 'U1' }],
    }))
    writeFileSync(join(runDir, 'scenarios', 'U1', 'check_journal.json'), JSON.stringify([
      { schema_version: 'qbt-check-event/v1', check_id: 'C1', status: 'pass' },
    ]))
    writeFileSync(join(runDir, 'control', 'events.jsonl'), [
      { identity: 'checkpoint-1', source_fingerprint: 'manifest-digest', summary: 'fixture is absent',
        observation_kind: 'prerequisite_failure', evidence_refs: ['evidence.json'],
        blocker_candidate: { blocker_id: 'B1', prerequisite_id: 'fixture-C', cause: 'fixture_absent',
          derived_hold_ids: ['U1'], affected_ids: ['FORGED'], next_action: 'trust_child' } },
      { type: 'blocker_resolved', blocker_id: 'B1', successful: true },
    ].map(JSON.stringify).join('\n') + '\n')

    const progress = readLiveProgress(runDir, { now: '2026-09-22T12:10:00.000Z' })

    expect(progress.coverage.units.status_counts).toEqual({ pass: 1 })
    expect(progress.coverage.checks.status_counts).toEqual({ pass: 1 })
    expect(progress.coverage.scenarios.status_counts).toEqual({ pass: 1 })
    expect(progress.blockers).toEqual([expect.objectContaining({ blocker_id: 'B1', state: 'resolved' })])
    expect(progress.blockers[0]).toMatchObject({ cause_class: 'fixture_absent', uncertainty: 'evidence_backed',
      provenance: 'controller_journal', affected_ids: ['U1'], derived_hold_ids: ['U1'],
      evidence: { refs: ['evidence.json'], summary: 'fixture is absent' }, next_action: 'continue' })
    expect(progress.source_versions['check_journal:U1']).toMatchObject({ cursor: 1, schema: 'qbt-check-event/v1' })
  })

  it('uses only known, partial, or unavailable time and cost provenance without seeded zeroes', () => {
    const base = { now: '2026-09-22T12:00:00.000Z', runId: 'r', version: 1, task: { scenarios: [] } }
    const known = buildLiveProgress({ ...base, usage: { coverage_status: 'complete',
      totals: { duration_ms: 1500, usd_estimate: 0.5 } } })
    const absent = buildLiveProgress({ ...base, usage: { coverage_status: 'not_reported',
      totals: { duration_ms: 0, usd_estimate: 0 } } })

    expect(known.time).toMatchObject({ active_seconds: 1.5, provenance: 'known' })
    expect(known.cost).toMatchObject({ amount: 0.5, provenance: 'known' })
    expect(absent.time).toMatchObject({ active_seconds: null, provenance: 'unavailable' })
    expect(absent.cost).toMatchObject({ amount: null, provenance: 'unavailable' })
    expect(buildLiveProgress({ ...base, auxiliary: [{ status: 'budget_exhausted' }] }).control_state)
      .toBe('paused_budget')
  })

  it('reports a typed error when the auxiliary root is a regular file', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'live-progress-auxiliary-file-'))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'auxiliary-file', scenarios: [] }))
    writeFileSync(join(runDir, 'auxiliary'), 'not a directory')
    let progress

    expect(() => { progress = readLiveProgress(runDir) }).not.toThrow()
    expect(progress.coverage.auxiliary.total).toBe(0)
    expect(progress.input_errors).toContainEqual(expect.objectContaining({
      source: 'auxiliary', kind: 'unreadable',
    }))
    expect(progress.control_state).toBe('needs_attention')
  })

  it('reports an observed auxiliary directory that vanishes before enumeration', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'live-progress-auxiliary-vanish-'))
    const auxiliaryRoot = join(runDir, 'auxiliary')
    mkdirSync(auxiliaryRoot)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'auxiliary-vanish', scenarios: [] }))
    let removed = false
    const auxiliaryIo = { ...fs, readdirSync: (path, options) => {
      if (!removed && path === auxiliaryRoot) {
        fs.rmSync(auxiliaryRoot, { recursive: true })
        removed = true
      }
      return fs.readdirSync(path, options)
    } }

    const progress = readLiveProgress(runDir, { auxiliaryIo })

    expect(progress.coverage.auxiliary.total).toBe(0)
    expect(progress.input_errors).toContainEqual(expect.objectContaining({
      source: 'auxiliary', kind: 'missing',
    }))
    expect(progress.control_state).toBe('needs_attention')
  })

  it('reads canonical findings summary and per-unit stores while ignoring run-root findings.jsonl', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'live-progress-findings-'))
    mkdirSync(join(runDir, 'scenarios', 'U1'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'findings', scenarios: [] }))
    writeFileSync(join(runDir, 'findings_summary.json'), JSON.stringify({ schema_version: 1, total: 2,
      authoritative_input_status: 'readable', reconciliation_status: 'reconciled',
      units: [{ unit_id: 'U1', unit_type: 'scenario', count: 2,
        artifact_path: join(runDir, 'scenarios', 'U1', 'findings.jsonl') }] }))
    writeFileSync(join(runDir, 'scenarios', 'U1', 'findings.jsonl'), [
      { finding_id: 'confirmed', state: 'confirmed', finding: 'real' },
      { finding_id: 'candidate', state: 'candidate', finding: 'review me' },
    ].map(JSON.stringify).join('\n') + '\n')
    writeFileSync(join(runDir, 'findings.jsonl'), `${JSON.stringify({ finding_id: 'forged-root' })}\n`)

    const progress = readLiveProgress(runDir, { now: '2026-09-22T12:00:00.000Z' })

    expect(progress.findings.summary).toMatchObject({ total: 2, reconciliation_status: 'reconciled' })
    expect(progress.findings.confirmed.map((row) => row.finding_id)).toEqual(['confirmed'])
    expect(progress.findings.candidates.map((row) => row.finding_id)).toEqual(['candidate'])
    expect(progress.source_versions.findings).toBeUndefined()
    expect(progress.source_versions.findings_summary.path).toBe('findings_summary.json')
    expect(progress.source_versions.findings_summary.digest).toBe(sha(JSON.stringify({ schema_version: 1, total: 2,
      authoritative_input_status: 'readable', reconciliation_status: 'reconciled',
      units: [{ unit_id: 'U1', unit_type: 'scenario', count: 2,
        artifact_path: join(runDir, 'scenarios', 'U1', 'findings.jsonl') }] })))
    expect(progress.source_versions['finding:scenarios/U1/findings.jsonl']).toMatchObject({
      cursor: 2, state: 'available',
    })
  })

  it('rejects a fixed findings summary that resolves outside the run', () => {
    const fixtureRoot = mkdtempSync(join(tmpdir(), 'live-progress-summary-boundary-'))
    const runDir = join(fixtureRoot, 'run')
    const privateSummary = join(fixtureRoot, 'private-summary.json')
    mkdirSync(runDir)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'confined-summary', scenarios: [] }))
    writeFileSync(privateSummary, JSON.stringify({ schema_version: 1, marker: 'private-summary' }))
    symlinkSync(privateSummary, join(runDir, 'findings_summary.json'))

    const progress = readLiveProgress(runDir, { now: '2026-09-22T12:00:00.000Z' })

    expect(progress.findings.summary).toBeNull()
    expect(JSON.stringify(progress)).not.toContain('private-summary')
    expect(progress.input_errors).toContainEqual(expect.objectContaining({
      source: 'findings_summary.json', kind: 'outside_run_dir',
    }))
  })

  it('reports a dangling fixed findings summary instead of treating it as initially absent', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'live-progress-summary-dangling-'))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'dangling-summary', scenarios: [] }))
    symlinkSync(join(runDir, 'missing-summary-target.json'), join(runDir, 'findings_summary.json'))

    const progress = readLiveProgress(runDir)

    expect(progress.findings.summary).toBeNull()
    expect(progress.input_errors).toContainEqual(expect.objectContaining({
      source: 'findings_summary.json', kind: 'missing',
    }))
    expect(progress.control_state).toBe('needs_attention')
  })

  it('reports a typed error for an invalid findings summary shape without throwing', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'live-progress-summary-shape-'))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'invalid-summary-shape', scenarios: [] }))
    writeFileSync(join(runDir, 'findings_summary.json'), JSON.stringify({ schema_version: 1, units: {} }))
    let progress

    expect(() => { progress = readLiveProgress(runDir) }).not.toThrow()
    expect(progress.findings.summary).toBeNull()
    expect(progress.input_errors).toContainEqual(expect.objectContaining({
      source: 'findings_summary.json', kind: 'invalid_shape',
    }))
    expect(progress.control_state).toBe('needs_attention')
  })

  it.each([
    ['null unit', [null]],
    ['unit without artifact path', [{ unit_id: 'U1' }]],
    ['unit with non-string artifact path', [{ unit_id: 'U1', artifact_path: 42 }]],
  ])('reports invalid_shape for a findings summary %s', (_case, units) => {
    const runDir = mkdtempSync(join(tmpdir(), 'live-progress-summary-unit-shape-'))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'invalid-summary-unit', scenarios: [] }))
    writeFileSync(join(runDir, 'findings_summary.json'), JSON.stringify({ schema_version: 1, units }))
    let progress

    expect(() => { progress = readLiveProgress(runDir) }).not.toThrow()
    expect(progress.findings.summary).toBeNull()
    expect(progress.input_errors).toContainEqual(expect.objectContaining({
      source: 'findings_summary.json', kind: 'invalid_shape',
    }))
    expect(progress.control_state).toBe('needs_attention')
  })

  it('rejects a declared in-run findings store outside canonical unit containers', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'live-progress-findings-layout-'))
    const findingsDir = join(runDir, 'context', 'forged')
    const findingsPath = join(findingsDir, 'findings.jsonl')
    mkdirSync(findingsDir, { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'canonical-findings', scenarios: [] }))
    writeFileSync(join(runDir, 'findings_summary.json'), JSON.stringify({ schema_version: 1, total: 1,
      units: [{ unit_id: 'forged', artifact_path: 'context/forged/findings.jsonl' }] }))
    writeFileSync(findingsPath, `${JSON.stringify({ finding_id: 'private-noncanonical', state: 'confirmed' })}\n`)

    const progress = readLiveProgress(runDir, { now: '2026-09-22T12:00:00.000Z' })

    expect(progress.findings.confirmed).toEqual([])
    expect(progress.findings.candidates).toEqual([])
    expect(JSON.stringify(progress)).not.toContain('private-noncanonical')
    expect(progress.input_errors).toContainEqual(expect.objectContaining({
      source: 'context/forged/findings.jsonl', kind: 'noncanonical_path',
    }))
  })

  it('rejects literal backslashes in a POSIX findings filename as noncanonical', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'live-progress-findings-backslash-'))
    const artifactPath = 'scenarios\\U1\\findings.jsonl'
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'backslash-findings', scenarios: [] }))
    writeFileSync(join(runDir, 'findings_summary.json'), JSON.stringify({ schema_version: 1,
      units: [{ unit_id: 'U1', artifact_path: artifactPath }] }))
    writeFileSync(join(runDir, artifactPath),
      `${JSON.stringify({ finding_id: 'private-backslash-name', state: 'confirmed' })}\n`)

    const progress = readLiveProgress(runDir)

    expect(progress.findings.confirmed).toEqual([])
    expect(JSON.stringify(progress)).not.toContain('private-backslash-name')
    expect(progress.input_errors).toContainEqual(expect.objectContaining({
      source: artifactPath, kind: 'noncanonical_path',
    }))
    expect(progress.control_state).toBe('needs_attention')
  })

  it('rejects declared and discovered findings stores that resolve outside the run', () => {
    const fixtureRoot = mkdtempSync(join(tmpdir(), 'live-progress-findings-boundary-'))
    const runDir = join(fixtureRoot, 'run')
    const siblingDir = join(fixtureRoot, 'private')
    const outsidePaths = ['absolute', 'traversal', 'symlink'].map((name) => {
      const path = join(siblingDir, name, 'findings.jsonl')
      mkdirSync(join(siblingDir, name), { recursive: true })
      writeFileSync(path, `${JSON.stringify({ finding_id: `private-${name}`, state: 'confirmed' })}\n`)
      return path
    })
    mkdirSync(join(runDir, 'scenarios', 'linked'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'confined-findings', scenarios: [] }))
    symlinkSync(outsidePaths[2], join(runDir, 'scenarios', 'linked', 'findings.jsonl'))
    writeFileSync(join(runDir, 'findings_summary.json'), JSON.stringify({ schema_version: 1, total: 3,
      units: [
        { unit_id: 'absolute', artifact_path: outsidePaths[0] },
        { unit_id: 'traversal', artifact_path: '../private/traversal/findings.jsonl' },
        { unit_id: 'linked', artifact_path: 'scenarios/linked/findings.jsonl' },
      ] }))

    const progress = readLiveProgress(runDir, { now: '2026-09-22T12:00:00.000Z' })

    expect(progress.findings.confirmed).toEqual([])
    expect(progress.findings.candidates).toEqual([])
    expect(JSON.stringify(progress)).not.toContain('private-absolute')
    expect(JSON.stringify(progress)).not.toContain('private-traversal')
    expect(JSON.stringify(progress)).not.toContain('private-symlink')
    expect(progress.input_errors.filter((error) => error.kind === 'outside_run_dir')).toHaveLength(3)
  })

  it('reports a discovered symlinked unit directory that resolves outside the run', () => {
    const fixtureRoot = mkdtempSync(join(tmpdir(), 'live-progress-unit-dir-symlink-'))
    const runDir = join(fixtureRoot, 'run')
    const privateUnit = join(fixtureRoot, 'private-unit')
    mkdirSync(join(runDir, 'scenarios'), { recursive: true })
    mkdirSync(privateUnit)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'symlinked-unit-dir', scenarios: [] }))
    writeFileSync(join(privateUnit, 'findings.jsonl'),
      `${JSON.stringify({ finding_id: 'private-symlinked-unit', state: 'confirmed' })}\n`)
    symlinkSync(privateUnit, join(runDir, 'scenarios', 'U1'))

    const progress = readLiveProgress(runDir)

    expect(progress.findings.confirmed).toEqual([])
    expect(JSON.stringify(progress)).not.toContain('private-symlinked-unit')
    expect(progress.input_errors).toContainEqual(expect.objectContaining({
      source: 'scenarios/U1/findings.jsonl', kind: 'outside_run_dir',
    }))
    expect(progress.control_state).toBe('needs_attention')
  })

  it('rejects a one-way parent symlink swap before opening a findings store', () => {
    const fixtureRoot = mkdtempSync(join(tmpdir(), 'live-progress-findings-swap-'))
    const runDir = join(fixtureRoot, 'run')
    const unitDir = join(runDir, 'scenarios', 'U1')
    const findingsPath = join(unitDir, 'findings.jsonl')
    const privateDir = join(fixtureRoot, 'private')
    mkdirSync(unitDir, { recursive: true })
    mkdirSync(privateDir)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'raced-findings', scenarios: [] }))
    writeFileSync(join(runDir, 'findings_summary.json'), JSON.stringify({ schema_version: 1,
      units: [{ unit_id: 'U1', artifact_path: findingsPath }] }))
    writeFileSync(findingsPath, `${JSON.stringify({ finding_id: 'safe-before-swap', state: 'confirmed' })}\n`)
    writeFileSync(join(privateDir, 'findings.jsonl'),
      `${JSON.stringify({ finding_id: 'private-after-swap', state: 'confirmed' })}\n`)
    let swapped = false
    const findingsIo = { ...fs, openSync: (path, flags) => {
      if (!swapped && path === findingsPath) {
        fs.renameSync(unitDir, `${unitDir}-before-swap`)
        fs.symlinkSync(privateDir, unitDir)
        swapped = true
      }
      return fs.openSync(path, flags)
    } }

    const progress = readLiveProgress(runDir, { now: '2026-09-22T12:00:00.000Z', findingsIo })

    expect(progress.findings.confirmed).toEqual([])
    expect(JSON.stringify(progress)).not.toContain('private-after-swap')
    expect(progress.input_errors).toContainEqual(expect.objectContaining({
      source: 'scenarios/U1/findings.jsonl', kind: 'outside_run_dir',
    }))
  })

  it('rejects raced findings paths and growth without disclosing records or throwing', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'live-progress-findings-growth-'))
    const findingsPath = join(runDir, 'scenarios', 'U1', 'findings.jsonl')
    mkdirSync(join(runDir, 'scenarios', 'U1'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'growing-findings', scenarios: [] }))
    writeFileSync(join(runDir, 'findings_summary.json'), JSON.stringify({ schema_version: 1,
      units: [{ unit_id: 'U1', artifact_path: findingsPath }] }))
    writeFileSync(findingsPath, `${JSON.stringify({ finding_id: 'private-growing', state: 'confirmed' })}\n`)
    let grew = false
    let findingsFd
    const findingsIo = { ...fs, openSync: (path, flags) => {
      const fd = fs.openSync(path, flags)
      if (path === findingsPath) findingsFd = fd
      return fd
    }, readSync: (...args) => {
      if (!grew && args[0] === findingsFd) {
        fs.appendFileSync(findingsPath, 'x'.repeat(8 * 1024 * 1024 + 1))
        grew = true
      }
      return fs.readSync(...args)
    } }

    const progress = readLiveProgress(runDir, { findingsIo })

    expect(progress.findings.confirmed).toEqual([])
    expect(JSON.stringify(progress)).not.toContain('private-growing')
    expect(progress.input_errors).toContainEqual(expect.objectContaining({
      source: 'scenarios/U1/findings.jsonl', kind: 'too_large',
    }))
  })

  it('rejects a same-inode findings mutation during descriptor read', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'live-progress-findings-mutation-'))
    const findingsPath = join(runDir, 'scenarios', 'U1', 'findings.jsonl')
    mkdirSync(join(runDir, 'scenarios', 'U1'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'mutating-findings', scenarios: [] }))
    writeFileSync(join(runDir, 'findings_summary.json'), JSON.stringify({ schema_version: 1,
      units: [{ unit_id: 'U1', artifact_path: findingsPath }] }))
    const safe = `${JSON.stringify({ finding_id: 'safe-mutation', state: 'confirmed' })}\n`
    const changed = safe.replace('safe-mutation', 'evil-mutation')
    writeFileSync(findingsPath, safe)
    let mutated = false
    let findingsFd
    const findingsIo = { ...fs, openSync: (path, flags) => {
      const fd = fs.openSync(path, flags)
      if (path === findingsPath) findingsFd = fd
      return fd
    }, readSync: (...args) => {
      const count = fs.readSync(...args)
      if (!mutated && args[0] === findingsFd) {
        fs.writeFileSync(findingsPath, changed)
        fs.utimesSync(findingsPath, new Date('2026-09-22T12:00:00.000Z'), new Date('2026-09-22T12:00:00.000Z'))
        mutated = true
      }
      return count
    } }

    const progress = readLiveProgress(runDir, { findingsIo })

    expect(progress.findings.confirmed).toEqual([])
    expect(progress.input_errors).toContainEqual(expect.objectContaining({
      source: 'scenarios/U1/findings.jsonl', kind: 'identity_changed',
    }))
  })

  it('rejects an observed findings container that vanishes during enumeration', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'live-progress-findings-vanish-'))
    const scenariosDir = join(runDir, 'scenarios')
    const findingsPath = join(scenariosDir, 'U1', 'findings.jsonl')
    mkdirSync(join(scenariosDir, 'U1'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'vanishing-findings', scenarios: [] }))
    writeFileSync(findingsPath, `${JSON.stringify({ finding_id: 'private-vanishing', state: 'confirmed' })}\n`)
    let removed = false
    const findingsIo = { ...fs, readdirSync: (path, options) => {
      if (!removed && path === scenariosDir) {
        fs.rmSync(scenariosDir, { recursive: true })
        removed = true
      }
      return fs.readdirSync(path, options)
    } }

    const progress = readLiveProgress(runDir, { findingsIo })

    expect(progress.findings.confirmed).toEqual([])
    expect(JSON.stringify(progress)).not.toContain('private-vanishing')
    expect(progress.input_errors).toContainEqual(expect.objectContaining({ source: 'scenarios', kind: 'missing' }))
  })

  it('rejects an observed findings file that vanishes before descriptor open', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'live-progress-findings-file-vanish-'))
    const findingsPath = join(runDir, 'objects', 'U1', 'findings.jsonl')
    mkdirSync(join(runDir, 'objects', 'U1'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'vanishing-file', scenarios: [] }))
    writeFileSync(join(runDir, 'findings_summary.json'), JSON.stringify({ schema_version: 1,
      units: [{ unit_id: 'U1', artifact_path: findingsPath }] }))
    writeFileSync(findingsPath, `${JSON.stringify({ finding_id: 'private-vanishing-file', state: 'confirmed' })}\n`)
    let removed = false
    const findingsIo = { ...fs, openSync: (path, flags) => {
      if (!removed && path === findingsPath) {
        fs.rmSync(findingsPath)
        removed = true
      }
      return fs.openSync(path, flags)
    } }

    const progress = readLiveProgress(runDir, { findingsIo })

    expect(progress.findings.confirmed).toEqual([])
    expect(JSON.stringify(progress)).not.toContain('private-vanishing-file')
    expect(progress.input_errors).toContainEqual(expect.objectContaining({
      source: 'objects/U1/findings.jsonl', kind: 'missing',
    }))
  })

  it('rejects an optional summary observed before it vanishes', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'live-progress-summary-vanish-'))
    const summaryPath = join(runDir, 'findings_summary.json')
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'vanishing-summary', scenarios: [] }))
    writeFileSync(summaryPath, JSON.stringify({ schema_version: 1, marker: 'private-vanishing-summary' }))
    let removed = false
    const findingsIo = { ...fs, realpathSync: (path) => {
      if (!removed && path === summaryPath) {
        fs.rmSync(summaryPath)
        removed = true
      }
      return fs.realpathSync(path)
    } }

    const progress = readLiveProgress(runDir, { findingsIo })

    expect(progress.findings.summary).toBeNull()
    expect(JSON.stringify(progress)).not.toContain('private-vanishing-summary')
    expect(progress.input_errors).toContainEqual(expect.objectContaining({
      source: 'findings_summary.json', kind: 'missing',
    }))
  })

  it('rejects a FIFO findings source without blocking', { timeout: 30_000 }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'live-progress-findings-fifo-'))
    const findingsPath = join(runDir, 'scenarios', 'U1', 'findings.jsonl')
    mkdirSync(join(runDir, 'scenarios', 'U1'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'fifo-findings', scenarios: [] }))
    writeFileSync(join(runDir, 'findings_summary.json'), JSON.stringify({ schema_version: 1,
      units: [{ unit_id: 'U1', artifact_path: findingsPath }] }))
    execFileSync('mkfifo', [findingsPath], { timeout: SMALL_BINARY_TIMEOUT_MS })
    const payload = `${JSON.stringify({ finding_id: 'private-fifo', state: 'confirmed' })}\n`
    const writer = spawn(process.execPath,
      ['-e', 'require("node:fs").writeFileSync(process.argv[1], process.argv[2])', findingsPath, payload],
      { timeout: NODE_TIMEOUT_MS })

    const progress = readLiveProgress(runDir)
    writer.kill()

    expect(progress.findings.confirmed).toEqual([])
    expect(JSON.stringify(progress)).not.toContain('private-fifo')
    expect(progress.input_errors).toContainEqual(expect.objectContaining({
      source: 'scenarios/U1/findings.jsonl', kind: 'nonregular',
    }))
  })

  it('fails closed when safe descriptor flags are unavailable', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'live-progress-findings-disabled-'))
    const findingsPath = join(runDir, 'scenarios', 'U1', 'findings.jsonl')
    mkdirSync(join(runDir, 'scenarios', 'U1'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'disabled-read', scenarios: [] }))
    writeFileSync(join(runDir, 'findings_summary.json'), JSON.stringify({ schema_version: 1,
      units: [{ unit_id: 'U1', artifact_path: findingsPath }] }))
    writeFileSync(findingsPath, `${JSON.stringify({ finding_id: 'private-disabled-read', state: 'confirmed' })}\n`)
    const findingsIo = { ...fs, constants: { ...fs.constants, O_NOFOLLOW: undefined } }

    const progress = readLiveProgress(runDir, { findingsIo })

    expect(progress.findings.summary).toBeNull()
    expect(progress.findings.confirmed).toEqual([])
    expect(JSON.stringify(progress)).not.toContain('private-disabled-read')
    expect(progress.input_errors).toContainEqual(expect.objectContaining({
      source: 'findings_summary.json', kind: 'unreadable',
    }))
  })

  it('keeps initially absent optional findings sources empty without errors', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'live-progress-findings-absent-'))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'absent-findings', scenarios: [] }))

    const progress = readLiveProgress(runDir)

    expect(progress.findings).toEqual({ summary: null, confirmed: [], candidates: [] })
    expect(progress.input_errors).toEqual([])
  })

  it('rejects an oversized findings store without reading its records', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'live-progress-findings-size-'))
    const findingsDir = join(runDir, 'scenarios', 'oversized')
    const findingsPath = join(findingsDir, 'findings.jsonl')
    mkdirSync(findingsDir, { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'bounded-findings', scenarios: [] }))
    writeFileSync(join(runDir, 'findings_summary.json'), JSON.stringify({ schema_version: 1, total: 1,
      units: [{ unit_id: 'oversized', artifact_path: findingsPath }] }))
    writeFileSync(findingsPath, `${JSON.stringify({ finding_id: 'private-oversized',
      state: 'confirmed', detail: 'x'.repeat(8 * 1024 * 1024) })}\n`)

    const progress = readLiveProgress(runDir, { now: '2026-09-22T12:00:00.000Z' })

    expect(progress.findings.confirmed).toEqual([])
    expect(JSON.stringify(progress)).not.toContain('private-oversized')
    expect(progress.input_errors).toContainEqual(expect.objectContaining({
      source: 'scenarios/oversized/findings.jsonl', kind: 'too_large',
    }))
  })

  it('rejects an oversized fixed findings summary without parsing it', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'live-progress-summary-size-'))
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'bounded-summary', scenarios: [] }))
    writeFileSync(join(runDir, 'findings_summary.json'), JSON.stringify({ schema_version: 1,
      marker: 'private-oversized-summary', detail: 'x'.repeat(8 * 1024 * 1024) }))

    const progress = readLiveProgress(runDir)

    expect(progress.findings.summary).toBeNull()
    expect(JSON.stringify(progress)).not.toContain('private-oversized-summary')
    expect(progress.input_errors).toContainEqual(expect.objectContaining({
      source: 'findings_summary.json', kind: 'too_large',
    }))
  })

  it('retains a valid disabled policy as off authority instead of reporting it invalid', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'live-progress-disabled-'))
    const prepared = join(runDir, 'context', 'execution-policy-prepared')
    mkdirSync(prepared, { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'disabled', scenarios: [] }))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'disabled' }))
    const manifest = { coverage_contract_version: 3, units: [] }, manifestBytes = JSON.stringify(manifest)
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), manifestBytes)
    writeFileSync(join(runDir, 'coverage_v3_unit_journal.json'), JSON.stringify({ events: [] }))
    const manifestDigest = sha(manifestBytes), planDigest = manifestDigest
    const policyBytes = JSON.stringify({ schema_version: 'qbt-execution-policy/v1', run_id: 'disabled',
      mode: 'enforce', plan_digest: planDigest, manifest_digest: manifestDigest })
    const bindingsBytes = JSON.stringify({ schema_version: 'qbt-prerequisite-bindings/v1',
      plan_digest: planDigest, manifest_digest: manifestDigest, bindings: [] })
    const policyPath = join(prepared, 'policy.json')
    const bindingsPath = join(prepared, 'bindings.json')
    writeFileSync(policyPath, policyBytes)
    writeFileSync(bindingsPath, bindingsBytes)
    writeFileSync(join(runDir, 'context', 'execution_policy_commit.json'), JSON.stringify({
      schema_version: 'qbt-execution-policy-commit/v1', status: 'disabled', policy_path: policyPath,
      publication_source: 'operator', bindings_path: bindingsPath,
      policy_digest: sha(policyBytes), bindings_digest: sha(bindingsBytes),
    }))

    const progress = readLiveProgress(runDir, { now: '2026-09-22T12:00:00.000Z' })

    expect(progress.policy_mode).toBe('off')
    expect(progress.policy_state).toBe('disabled')
    expect(progress.input_errors).toEqual([])
  })
})
