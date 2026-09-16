import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { deflateSync } from 'node:zlib'
import {
  buildAnnotationExitGate,
  buildVisualExitGate,
  confinedPngEvidence,
  decodePng,
  finalReportStatus,
  resolveLatestRun,
  serializeGate,
  verifyVisuals,
} from '../../verifyBcin8194AnnotationExitGate.mjs'

const pngCrc32 = (bytes) => {
  let crc = 0xffffffff
  for (const byte of bytes) { crc ^= byte; for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1)) }
  return (crc ^ 0xffffffff) >>> 0
}
const pngChunk = (type, data) => {
  const name = Buffer.from(type); const length = Buffer.alloc(4); const checksum = Buffer.alloc(4)
  length.writeUInt32BE(data.length); checksum.writeUInt32BE(pngCrc32(Buffer.concat([name, data])))
  return Buffer.concat([length, name, data, checksum])
}
const indexedPng = ({ palette, index = 0 }) => {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 3
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr), pngChunk('PLTE', palette),
    pngChunk('IDAT', deflateSync(Buffer.from([0, index]))), pngChunk('IEND', Buffer.alloc(0)),
  ])
}

const STAGES = [
  'init', 'dependency_classification', 'profile_collection', 'test_objects_manifest', 'test_plan', 'review',
  'user_plan_approval', 'object_creation', 'execution', 'knowledge_save', 'final_report',
  'repro_report', 'suggestion_generation', 'github_issues',
]

const phase = (stage) => ({
  stage,
  ran: true,
  disposition: 'closed_clean',
  execution_mode: null,
  execution_mode_reason: null,
  expected_llm_calls: 0,
  attempts: [{
    outcome: 'closed', opened_at: '2026-08-03T01:00:00.000Z', ended_at: '2026-08-03T01:00:01.000Z',
    duration_ms: 1000, timing_source: 'cost',
  }],
  artifacts: { in: [], out: [] },
  steps: [],
})

const CALLS = [
  ['dependency_classification::1::dep-classifier::classifier-output.json', 'dependency_classification'],
  ['execution::1::unit::campaign_83808155:master::1', 'execution'],
  ['execution::1::unit::campaign_fcaab110:master::1', 'execution'],
  ['final_report::1::final-report::final_report.md', 'final_report'],
  ['suggestion_generation::1::improvement-suggester::improvement_suggestions.md', 'suggestion_generation'],
]
const calls = () => CALLS.map(([callId, stage], index) => ({
  call_id: callId,
  stage,
  lifecycle: 'completed',
  tokens_total: 100 + index,
  token_source: index % 2 === 0 ? 'exact' : 'estimated_chars_div_4',
  prompt_bytes: 500 + index,
  duration_ms: 1000 + index,
  timing_source: 'orchestrator_envelope',
}))

const scenario = (id) => ({
  id,
  status: 'pass',
  priority: 'P0',
  duration_ms: 2000,
  screenshot_evidence: (id === 'campaign_fcaab110:master'
    ? ['001-before.png', '002-action.png', '003-final.png']
    : ['final.png'])
    .map((name) => ({ path: `scenarios/${id}/screenshots/${name}`, decoded: true, confined: true })),
  ...(id === 'campaign_fcaab110:master' ? {
    subscription_navigation: {
      contract_version: 1, surface: 'Library-SubscriptionList', scope: 'navigation-only', recovery_attempts: 1,
      observations: [
        { phase: 'before', status: 'pass', screenshot: `scenarios/${id}/screenshots/001-before.png`, detail: 'The subscription control was hidden because the sidebar was collapsed.' },
        { phase: 'action', status: 'pass', screenshot: `scenarios/${id}/screenshots/002-action.png`, detail: 'After expanding the sidebar, the entry was visible and hit-testable.' },
        { phase: 'final', status: 'pass', oracle: 'grid_headers', screenshot: `scenarios/${id}/screenshots/003-final.png`, authentication_error_visible: false, environment_error_visible: false },
      ],
    },
  } : {}),
})

const passingEvidence = () => {
  const phases = STAGES.map(phase)
  Object.assign(phases.find((row) => row.stage === 'test_plan'), {
    execution_mode: 'deterministic_projection', expected_llm_calls: 0,
    execution_mode_reason: 'v3 contract ingest and projection',
  })
  Object.assign(phases.find((row) => row.stage === 'review'), {
    execution_mode: 'deterministic_integrity_review', expected_llm_calls: 0,
    execution_mode_reason: 'v3 frozen manifest integrity review',
  })
  Object.assign(phases.find((row) => row.stage === 'user_plan_approval'), {
    execution_mode: 'operator_gate_skipped', expected_llm_calls: 0,
    execution_mode_reason: '--skip-confirm accepted the frozen snapshot',
  })
  Object.assign(phases.find((row) => row.stage === 'object_creation'), {
    execution_mode: 'inventory_reuse_skipped', expected_llm_calls: 0,
    execution_mode_reason: 'inventory reuse satisfied every object',
  })
  phases[0].artifacts.in.push({
    name: 'objects_to_create.seed.json', artifact_state: 'not_supplied', missing: false,
    applicability_reason: 'optional input was not supplied', activation_condition: '--objects-to-create',
    impact: 'dependency classification uses the plan and inventory',
  })
  phases[1].artifacts.out.push(
    { name: 'objects_audit_report.md', artifact_state: 'not_applicable', missing: false, applicability_reason: 'v2-only', activation_condition: 'v2 seed audit', impact: 'none for v3' },
    { name: 'objects_to_create.json', artifact_state: 'not_applicable', missing: false, applicability_reason: 'legacy monolith', activation_condition: 'legacy contract', impact: 'canonical v3 evidence is used' },
  )
  phases.find((row) => row.stage === 'user_plan_approval').artifacts.out.push({
    name: 'v3_user_feedback.md', artifact_state: 'skipped', missing: false,
    applicability_reason: '--skip-confirm', activation_condition: 'operator supplies revision feedback',
    impact: 'frozen snapshot was accepted without feedback',
  })
  return {
    feature: 'BCIN-8194',
    run_id: '20260803T010000Z-fresh',
    excluded_run_ids: ['20260802T122459Z-361688b5'],
    run: { status: 'finalized', started_at: '2026-08-03T01:00:00.000Z', finalized_at: '2026-08-03T02:00:00.000Z' },
    baseline_timestamp: '2026-08-02T12:46:01.888Z',
    run_path: { run_dir: '/main/output/qa-browser-test/BCIN-8194/runs/20260803T010000Z-fresh', runs_root: '/main/output/qa-browser-test/BCIN-8194/runs', physically_confined: true },
    headline: { wall_clock_ms: 60_000, llm_tokens_total: 510, llm_calls: 5 },
    artifact_scan: { ran: true, complete: true, errors: [], truncated: null },
    phases,
    llm_calls: calls(),
    run_usage: { coverage_status: 'complete', missing_keys: [], totals: { total_tokens: 615 } },
    findings_summary: {
      total: 1, consolidated_count: 1, attributed_count: 1,
      authoritative_input_status: 'present', reconciliation_status: 'reconciled', reconciliation_errors: [],
    },
    scenarios: [scenario('campaign_83808155:master'), scenario('campaign_fcaab110:master')],
    unit_journal_units: [{ unit_id: 'campaign_83808155:master', status: 'pass' }, { unit_id: 'campaign_fcaab110:master', status: 'pass' }],
    final_report_status: 'pass',
    trace_health: { unparsable_lines: 0, write_failures: [] },
    completeness: { verdict: 'pass', violations: [] },
    trace_errors: [],
  }
}

const NAMES = [
  '01-headline-walltime-token-total.png',
  '02-s1-seed-not-supplied.png',
  '03-s2-v3-artifacts-not-applicable.png',
  '04-s4-contract-ingest-projection.png',
  '05-s5-deterministic-review-no-agent.png',
  '06-s6-skip-confirm-reason.png',
  '07-s7-inventory-reuse-skipped.png',
  '08-s8-prompt-size-findings.png',
  '09-s8-png-artifact-rendered.png',
  '10-final-pass-and-cost.png',
]
const VISUAL_MAP = [
  [['headline-accounting'], ['00ff7731-ad97-4f80-881c-3e7b8d26a4fb']],
  [['artifact-applicability'], ['bccf32f0-219e-4dd5-b7a8-0164b0d60c8b']],
  [['artifact-applicability'], ['feb5aad8-f4a8-4086-b7c6-6078c407ea6d']],
  [['v3-stage-modes'], ['d6d250db-c6cb-4cd9-a4e4-087f7868ec1a', 'd1d1e200-f850-4f48-8ab4-eae9a482f3bf']],
  [['v3-stage-modes'], ['9e0f12c4-c502-4c46-961c-b23b6a957fe0']],
  [['v3-stage-modes', 'artifact-applicability'], ['e63178f4-1d7a-42b9-9deb-7d62a2eb7ec6']],
  [['v3-stage-modes'], ['982ce6d3-3216-461a-8df9-d85f00ffd3ea']],
  [['llm-accounting', 'findings-reconciliation'], ['dfa9afba-6127-4df9-96ba-49523cc3da94', '21e41af9-3cd6-4c38-b2f9-ce60bf95a107']],
  [['scenario-screenshots'], ['5e3ab73a-e0ff-482f-8984-0251ab94f197']],
  [['scenario-results', 'scenario-timing', 'final-report'], ['2cc87116-be25-414a-8a6a-c72e5d5dfa8e']],
]

const visualFixture = () => ({
  manifest: {
    source_run_id: '20260803T010000Z-fresh',
    scenario_evidence: ['campaign_83808155:master', 'campaign_fcaab110:master'].map((scenarioId) => ({
      scenario_id: scenarioId, source_run_id: '20260803T010000Z-fresh', screenshot_paths: [`scenario-evidence/${scenarioId}/final.png`],
    })),
    screenshots: NAMES.map((name, index) => ({
      requirement_ids: VISUAL_MAP[index][0], annotation_ids: VISUAL_MAP[index][1],
      source_run_id: '20260803T010000Z-fresh', screenshot_path: name,
      page_or_artifact_path: `/run/${index + 1}`, viewport: { width: 1400, height: 900 },
      sha256: `${index + 1}`.padStart(64, '0'),
      dom_assertion: { assertion: `requirement ${index + 1} is visible`, passed: true },
    })),
  },
  files: NAMES.map((name, index) => ({
    path: name, exists: true, direct_child: true, sha256: `${index + 1}`.padStart(64, '0'),
    png: { decoded: true, width: 1400, height: 900 },
  })),
  annotationGate: buildAnnotationExitGate(passingEvidence()),
  scenarioFiles: ['campaign_83808155:master', 'campaign_fcaab110:master'].map((scenarioId) => ({ path: `scenario-evidence/${scenarioId}/final.png`, exists: true, confined: true, png: { decoded: true } })),
})

describe('BCIN-8194 annotation exit gate', () => {
  it('passes a fresh finalized run only when every annotation-derived assertion passes', () => {
    const input = passingEvidence()
    input.llm_calls[0].timing_source = null
    const result = buildAnnotationExitGate(input)

    expect(result).toMatchObject({
      feature: 'BCIN-8194', run_id: '20260803T010000Z-fresh', verdict: 'pass', failed_checks: 0,
      metrics: { phases: 14, llm_calls: 5, scenarios_passed: 2, prompt_bytes: 2510 },
    })
    expect(result.coverage.annotation_rows).toHaveLength(16)
    expect(result.coverage.improvement_recommendations).toHaveLength(4)
  })

  it('rejects the excluded old run and preserves all old-run failure evidence', () => {
    const input = passingEvidence()
    input.run_id = '20260802T122459Z-361688b5'
    input.phases[2].attempts[0].timing_source = 'unavailable'
    input.llm_calls[0].prompt_bytes = 0
    input.trace_errors.push({ outcome_code: 'usage_backfill_read_failed' })
    input.scenarios[1] = { ...input.scenarios[1], status: 'blocked', duration_ms: 0, screenshot_evidence: [] }
    input.unit_journal_units[1].status = 'blocked'
    input.final_report_status = 'partial'

    const result = buildAnnotationExitGate(input)

    expect(result.verdict).toBe('fail')
    expect(result.checks.filter((row) => row.status === 'fail').map((row) => row.id)).toEqual(expect.arrayContaining([
      'fresh-run', 'phase-timing', 'llm-accounting', 'usage-backfill',
      'scenario-results', 'scenario-timing', 'scenario-screenshots', 'final-report',
    ]))
  })

  it('rejects stale files that contradict not-supplied, not-applicable, or skipped trace state', () => {
    const input = passingEvidence()
    input.phases[0].artifacts.in[0].present = true

    expect(buildAnnotationExitGate(input).checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'artifact-applicability', status: 'fail' }),
    ]))
  })

  it('rejects an incomplete disk scan even when trace applicability rows look valid', () => {
    const input = passingEvidence()
    input.artifact_scan = {
      ran: true,
      complete: false,
      errors: [{ code: 'EACCES', message: 'permission denied' }],
      truncated: 'stopped before the full run was scanned',
    }

    expect(buildAnnotationExitGate(input).checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'artifact-applicability', status: 'fail' }),
    ]))
  })

  it('rejects path escape, stale selection, an untimed earlier attempt, wrong calls, token labels, campaign ids, and hidden journal units', () => {
    const input = passingEvidence()
    input.run_path.physically_confined = false
    input.run.started_at = '2026-08-01T00:00:00.000Z'
    input.phases[0].attempts.unshift({ outcome: 'failed', opened_at: null, ended_at: null, duration_ms: 0, timing_source: 'unavailable' })
    input.llm_calls[0].call_id = input.llm_calls[1].call_id
    input.llm_calls[2].stage = 'review'
    input.llm_calls[3].token_source = 'measured'
    input.scenarios[0].id = 'campaign_spoof:master'
    input.unit_journal_units.push({ unit_id: 'campaign_hidden:master', status: 'pass' })

    const failed = buildAnnotationExitGate(input).checks.filter((row) => row.status === 'fail').map((row) => row.id)
    expect(failed).toEqual(expect.arrayContaining(['fresh-run', 'phase-timing', 'llm-accounting', 'scenario-results']))
  })

  it('rejects malformed, reversed, or irreconcilable phase timing', () => {
    const malformed = passingEvidence()
    Object.assign(malformed.phases[0].attempts[0], { opened_at: 'garbage', ended_at: 'also-garbage', duration_ms: 100 })
    const reversed = passingEvidence()
    Object.assign(reversed.phases[0].attempts[0], { opened_at: '2026-08-03T01:00:01.000Z', ended_at: '2026-08-03T01:00:00.000Z', duration_ms: 100 })
    const mismatched = passingEvidence()
    mismatched.phases[0].attempts[0].duration_ms = 999
    const unsourced = passingEvidence()
    unsourced.phases[0].attempts[0].timing_source = null

    for (const input of [malformed, reversed, mismatched, unsourced]) {
      expect(buildAnnotationExitGate(input).checks).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: 'phase-timing', status: 'fail' }),
      ]))
    }
  })

  it('rejects unbounded subscription recovery and missing sidebar preflight evidence', () => {
    const input = passingEvidence()
    input.scenarios[1].subscription_navigation.recovery_attempts = 2
    input.scenarios[1].subscription_navigation.observations[1].detail = null

    const result = buildAnnotationExitGate(input)
    expect(result.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'subscription-recovery', status: 'fail' }),
      expect.objectContaining({ id: 'subscription-sidebar-preflight', status: 'fail' }),
    ]))
    expect(result.coverage.improvement_recommendations[1].status).toBe('fail')
    expect(result.coverage.improvement_recommendations[2].status).toBe('fail')
  })

  it('accepts structured visible and hit-testable sidebar preflight evidence', () => {
    const input = passingEvidence()
    const observations = input.scenarios[1].subscription_navigation.observations
    observations[0] = {
      phase: 'before', status: 'pass', screenshot: 'scenarios/campaign_fcaab110:master/screenshots/001-before.png',
      sidebar_visible: true, sidebar_hit_testable: true,
    }
    observations[1] = {
      phase: 'action', status: 'pass', screenshot: 'scenarios/campaign_fcaab110:master/screenshots/002-action.png',
      action: 'clicked [data-feature-id=library-sidebar-subscriptions]',
    }

    expect(buildAnnotationExitGate(input).checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'subscription-sidebar-preflight', status: 'pass' }),
    ]))
  })

  it('rejects failed or unbound subscription observations', () => {
    const failed = passingEvidence()
    failed.scenarios[1].subscription_navigation.observations[1].status = 'fail'
    const unbound = passingEvidence()
    unbound.scenarios[1].subscription_navigation.observations[0].screenshot = 'scenarios/campaign_fcaab110:master/screenshots/not-captured.png'

    for (const input of [failed, unbound]) {
      expect(buildAnnotationExitGate(input).checks).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: 'subscription-sidebar-preflight', status: 'fail' }),
      ]))
    }
  })

  it('requires a distinct decoded screenshot for each subscription observation', () => {
    const input = passingEvidence()
    const scenarioRow = input.scenarios[1]
    const onePath = scenarioRow.subscription_navigation.observations[2].screenshot
    scenarioRow.subscription_navigation.observations.forEach((row) => { row.screenshot = onePath })
    scenarioRow.screenshot_evidence = scenarioRow.screenshot_evidence.filter((row) => row.path === onePath)

    expect(buildAnnotationExitGate(input).checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'subscription-recovery', status: 'fail' }),
      expect.objectContaining({ id: 'subscription-sidebar-preflight', status: 'fail' }),
    ]))
  })

  it('rejects a decoded scenario screenshot that escaped the selected run', () => {
    const input = passingEvidence()
    input.scenarios[0].screenshot_evidence[0].confined = false

    expect(buildAnnotationExitGate(input).checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'scenario-screenshots', status: 'fail' }),
    ]))
  })

  it('refuses latest selection when every non-excluded finalized run predates the baseline', () => {
    const mainRoot = mkdtempSync(join(tmpdir(), 'bcin-gate-'))
    const runsRoot = join(mainRoot, 'output', 'qa-browser-test', 'BCIN-8194', 'runs')
    for (const [id, finalizedAt] of [['20260802T122459Z-361688b5', '2026-08-02T12:46:01.888Z'], ['20260801T000000Z-older', '2026-08-01T01:00:00.000Z']]) {
      mkdirSync(join(runsRoot, id), { recursive: true })
      writeFileSync(join(runsRoot, id, 'run.json'), JSON.stringify({ finalized_at: finalizedAt }))
    }
    expect(() => resolveLatestRun(mainRoot, 'BCIN-8194', ['20260802T122459Z-361688b5'])).toThrow(/newer finalized/i)
  })

  it('fails closed when an excluded baseline has no finalized run metadata', () => {
    const mainRoot = mkdtempSync(join(tmpdir(), 'bcin-gate-baseline-'))
    const runsRoot = join(mainRoot, 'output', 'qa-browser-test', 'BCIN-8194', 'runs')
    mkdirSync(join(runsRoot, '20260802T122459Z-361688b5'), { recursive: true })
    mkdirSync(join(runsRoot, '20260803T010000Z-fresh'), { recursive: true })
    writeFileSync(join(runsRoot, '20260803T010000Z-fresh', 'run.json'), JSON.stringify({ finalized_at: '2026-08-03T02:00:00.000Z' }))

    expect(() => resolveLatestRun(mainRoot, 'BCIN-8194', ['20260802T122459Z-361688b5'])).toThrow(/baseline.*finalized/i)
  })

  it('serializes without clock-derived fields and with one trailing newline', () => {
    const result = buildAnnotationExitGate(passingEvidence())
    const serialized = serializeGate(result)
    expect(serialized).toMatch(/^\{\n  "schema_version": 1,/)
    expect(serialized).toMatch(/\}\n$/)
    expect(serialized).not.toMatch(/generated_at|verified_at/)
  })

  it('recognizes the exact bold coverage status syntax emitted by the report formatter', () => {
    expect(finalReportStatus('## Coverage Status\n\n**Overall:** pass\n')).toBe('pass')
    expect(finalReportStatus('## Coverage Status\n\n**Overall:** pass_with_parity\n')).toBe('pass')
    expect(finalReportStatus('**Overall:** fail\n- Pass: 2\n- Fail: 0\n- Blocked: 0\n- Unsupported: 0\n')).toBe('partial')
    expect(finalReportStatus('**Overall:** pass\n- Pass: 1\n- Fail: 1\n- Blocked: 0\n')).toBe('partial')
    expect(finalReportStatus('**Overall:** pass\n- Pass: 2\n- Fail: 0\n- Blocked: 0\n\n**Overall:** fail\n- Fail: 1\n')).toBe('partial')
    expect(finalReportStatus('> **Overall:** pass\n\n**Overall:** fail\n- Pass: 2\n- Fail: 0\n- Blocked: 0\n')).toBe('partial')
  })
})

describe('BCIN-8194 visual exit gate', () => {
  it('accepts exactly the ten named unique 1400x900 decoded and hashed captures', () => {
    expect(buildVisualExitGate(visualFixture())).toMatchObject({ verdict: 'pass', failed_checks: 0, screenshot_count: 10 })
  })

  it('rejects an over-count manifest before decoding any PNG', () => {
    const reviewDir = mkdtempSync(join(tmpdir(), 'bcin-visual-count-'))
    const manifestPath = join(reviewDir, 'visual-review-manifest.json')
    writeFileSync(manifestPath, JSON.stringify({
      source_run_id: 'fresh',
      screenshots: Array.from({ length: 11 }, (_, index) => ({ screenshot_path: `${index}.png` })),
      scenario_evidence: [],
    }))
    const decoded = []

    const gate = verifyVisuals(manifestPath, { readPngEvidence: (path) => { decoded.push(path); throw new Error('must not decode') } })

    expect(gate.verdict).toBe('fail')
    expect(decoded).toEqual([])
  })

  it('rejects a duplicate, hash mismatch, wrong viewport, undecodable PNG, and failed DOM assertion', () => {
    const input = visualFixture()
    input.manifest.screenshots[1].screenshot_path = NAMES[0]
    input.manifest.screenshots[2].sha256 = 'f'.repeat(64)
    input.manifest.screenshots[3].viewport.width = 1399
    input.manifest.screenshots[4].dom_assertion.passed = false
    input.files[5].png.decoded = false

    const result = buildVisualExitGate(input)

    expect(result.verdict).toBe('fail')
    expect(result.checks.filter((row) => row.status === 'fail').map((row) => row.id)).toEqual(expect.arrayContaining([
      'visual-names', 'visual-unique', 'visual-hashes', 'visual-viewports', 'visual-decode', 'visual-dom-assertions',
    ]))
  })

  it('rejects nested captures, an unbound A3 result, forged mappings, and missing scenario evidence', () => {
    const input = visualFixture()
    input.manifest.screenshots[0].screenshot_path = `nested/${NAMES[0]}`
    input.files[0].path = `nested/${NAMES[0]}`
    input.files[0].direct_child = false
    input.annotationGate.run_id = 'different-run'
    input.manifest.screenshots[1].annotation_ids = ['forged']
    input.manifest.scenario_evidence[1].screenshot_paths = []

    const failed = buildVisualExitGate(input).checks.filter((row) => row.status === 'fail').map((row) => row.id)
    expect(failed).toEqual(expect.arrayContaining(['visual-direct-children', 'visual-a3-binding', 'visual-exact-mappings', 'visual-scenario-evidence']))
  })

  it('rejects a partial A3 gate that claims pass with only freshness checks', () => {
    const input = visualFixture()
    input.annotationGate = {
      schema_version: 1,
      verdict: 'pass',
      failed_checks: 0,
      passed_checks: 2,
      run_id: input.manifest.source_run_id,
      checks: [{ id: 'fresh-run', status: 'pass' }, { id: 'run-finalized', status: 'pass' }],
      coverage: { annotation_rows: [], improvement_recommendations: [] },
    }

    expect(buildVisualExitGate(input).checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'visual-a3-binding', status: 'fail' }),
    ]))
  })

  it('rejects forged A3 coverage rows even when every check id says pass', () => {
    const input = visualFixture()
    input.annotationGate.coverage.annotation_rows = Array.from({ length: 16 }, () => ({ status: 'pass' }))
    input.annotationGate.coverage.improvement_recommendations = Array.from({ length: 4 }, () => ({ status: 'pass' }))

    expect(buildVisualExitGate(input).checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'visual-a3-binding', status: 'fail' }),
    ]))
  })

  it('rejects traversal and realpath escapes in scenario evidence', () => {
    const input = visualFixture()
    input.manifest.scenario_evidence[0].screenshot_paths = ['scenario-evidence/../../../outside/final.png']
    input.scenarioFiles[0] = { path: 'scenario-evidence/../../../outside/final.png', exists: true, confined: false, png: { decoded: true } }

    expect(buildVisualExitGate(input).checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'visual-scenario-evidence', status: 'fail' }),
    ]))
  })

  it('rejects one screenshot reused across both scenario rows', () => {
    const input = visualFixture()
    input.manifest.scenario_evidence[1].screenshot_paths = [...input.manifest.scenario_evidence[0].screenshot_paths]

    expect(buildVisualExitGate(input).checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'visual-scenario-evidence', status: 'fail' }),
    ]))
  })

  it('rejects a scenario-evidence root symlinked outside the review directory', () => {
    const reviewDir = mkdtempSync(join(tmpdir(), 'bcin-visual-root-'))
    const outside = mkdtempSync(join(tmpdir(), 'bcin-visual-outside-'))
    try {
      const root = join(reviewDir, 'scenario-evidence')
      symlinkSync(outside, root, 'dir')
      const path = join(outside, 'final.png')
      writeFileSync(path, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'))

      expect(confinedPngEvidence({ root, rootParent: reviewDir, base: reviewDir, path: 'scenario-evidence/final.png' }).confined).toBe(false)
    } finally {
      rmSync(reviewDir, { recursive: true, force: true })
      rmSync(outside, { recursive: true, force: true })
    }
  })

  it('rejects a bad PNG CRC and an IDAT chunk before IHDR', () => {
    const valid = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
    const badCrc = Buffer.from(valid)
    badCrc[badCrc.length - 1] ^= 1
    const chunks = []; let offset = 8
    while (offset < valid.length) { const length = valid.readUInt32BE(offset); const end = offset + length + 12; chunks.push({ type: valid.toString('ascii', offset + 4, offset + 8), bytes: valid.subarray(offset, end) }); offset = end }
    const illegalOrder = Buffer.concat([valid.subarray(0, 8), chunks.find((row) => row.type === 'IDAT').bytes, chunks.find((row) => row.type === 'IHDR').bytes, chunks.find((row) => row.type === 'IEND').bytes])

    expect(() => decodePng(badCrc)).toThrow(/CRC/i)
    expect(() => decodePng(illegalOrder)).toThrow(/IHDR.*first|chunk order/i)
  })

  it('rejects oversized PNG dimensions before inflating pixels', () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
    png.writeUInt32BE(100_000, 16)
    png.writeUInt32BE(100_000, 20)
    let crc = 0xffffffff
    for (const byte of png.subarray(12, 29)) {
      crc ^= byte
      for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
    }
    png.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 29)

    expect(() => decodePng(png)).toThrow(/PNG dimensions exceed|PNG pixel payload exceeds/)
  })

  it.each([
    ['an empty palette', indexedPng({ palette: Buffer.alloc(0) })],
    ['a palette whose length is not divisible by three', indexedPng({ palette: Buffer.from([0, 0]) })],
    ['a palette index outside the declared palette', indexedPng({ palette: Buffer.from([0, 0, 0]), index: 1 })],
  ])('rejects indexed PNGs with %s', (_label, png) => {
    expect(() => decodePng(png)).toThrow(/palette|PLTE/i)
  })
})
