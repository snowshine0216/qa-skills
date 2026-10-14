import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { writeFindingsSummaryArtifact } from '../../lib/run-reporting/findingsSummaryArtifact.mjs'
import { buildFinalReportPrompt } from '../../lib/run-reporting/finalReportBuilder.mjs'
import { runFinalReport } from '../../lib/run-reporting/finalReportStage.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'

const json = async (path, value) => {
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, canonicalLeanJson(value))
}
const states = ['proposed', 'running', 'not_explored', 'blocked', 'inconclusive',
  'budget_exhausted', 'cancelled', 'passed', 'finding']

async function fixture() {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-charter-risk-report-'))
  await json(join(runDir, 'run.json'), { run_id: 'run-1' })
  await json(join(runDir, 'task.json'), { run_id: 'run-1', scenarios: [] })
  const manifest = { coverage_contract_version: 3, units: [{ unit_id: 'planned-A' }] }
  await json(join(runDir, 'coverage_execution_manifest.json'), manifest)
  const risk = { availability: 'available', total: states.length,
    status_counts: Object.fromEntries(states.map((state) => [state, 1])),
    records: states.map((state, index) => ({ charter_id: `charter-${index + 1}`, state,
      reason: state === 'not_explored' ? 'feature_absent' : null, planned_credit: false,
      evidence_refs: state === 'finding' ? ['auxiliary/charter-9/evidence/finding.json'] : [] })),
    time: { spent_seconds: 48, outstanding_reserved_seconds: 300,
      refunded_seconds: 252, provenance: 'known' },
    actions: { used: 3, limit: 24, provenance: 'known' } }
  await writeFile(join(runDir, 'events.jsonl'), '{"kind":"root-only"}\n')
  const controllerBytes = '{"type":"checkpoint","sequence":1}\n{"type":"checkpoint","sequence":2}\n'
  await mkdir(join(runDir, 'control'), { recursive: true })
  await writeFile(join(runDir, 'control', 'events.jsonl'), controllerBytes)
  await json(join(runDir, 'auxiliary', 'charter-9', 'evidence', 'finding.json'), { observed: true })
  await mkdir(join(runDir, 'exploration'), { recursive: true })
  await writeFile(join(runDir, 'exploration', 'risk_journal.jsonl'),
    '{"poison":"RAW_RISK_MUST_NOT_BYPASS_TYPED_LIVE"}\n')
  for (const record of risk.records) {
    await json(join(runDir, 'exploration', 'commits', `${record.charter_id}.json`), {
      record: record.charter_id, reservation_identity: { aux_id: record.charter_id, generation: 1 } })
    await json(join(runDir, 'exploration', 'charters', `${record.charter_id}.json`), { record: record.charter_id })
    await json(join(runDir, 'auxiliary', record.charter_id, 'manifest.json'), { record: record.charter_id })
    await json(join(runDir, 'exploration', 'action-budgets', `${record.charter_id}-1.json`), { record: record.charter_id })
  }
  const named = [['run', 'run.json'], ['task', 'task.json'],
    ['manifest', 'coverage_execution_manifest.json'], ['controller', 'control/events.jsonl'],
    ['risk_journal', 'exploration/risk_journal.jsonl'], ...risk.records.flatMap((record) => [
      [`exploration_pointer:${record.charter_id}`, `exploration/commits/${record.charter_id}.json`],
      [`exploration_charter:${record.charter_id}`, `exploration/charters/${record.charter_id}.json`],
      [`exploration_auxiliary:${record.charter_id}`, `auxiliary/${record.charter_id}/manifest.json`],
      [`exploration_budget:${record.charter_id}`, `exploration/action-budgets/${record.charter_id}-1.json`],
    ])]
  const sources = Object.fromEntries(await Promise.all(named.map(async ([key, name]) => [key, {
    path: name, state: 'available', digest: sha256Bytes(await readFile(join(runDir, name))),
    cursor: name.endsWith('.jsonl') ? (await readFile(join(runDir, name), 'utf8')).trim().split('\n').length : null }])))
  const live = {
    schema_version: 'qbt-live-progress/v1', exploration_risk: risk,
    run_identity: { run_id: 'run-1' }, generated_at: new Date().toISOString(),
    event_cursor: 2, source_versions: sources,
    coverage: { units: { total: 1, status_counts: { pending: 1 } } } }
  await json(join(runDir, 'reports', 'live_progress.json'), live)
  await json(join(runDir, 'auxiliary', 'charter-9', 'result.json'), {
    behavioral_candidates: [{ poison: 'RAW_CANDIDATE_MUST_NOT_BYPASS_TYPED_LIVE' }] })
  return { runDir, manifestPath: join(runDir, 'coverage_execution_manifest.json'), risk, live,
    controllerBytes }
}

describe('final report charter risk', () => {
  it('reports typed charter risk and spend without planned coverage credit', async () => {
    const files = await fixture()
    const manifestBefore = await readFile(files.manifestPath, 'utf8')

    const summary = await writeFindingsSummaryArtifact(files.runDir)
    expect(summary.exploration_risk).toEqual({ ...files.risk,
      evidence_path: join(files.runDir, 'reports', 'live_progress.json'), errors: [] })
    expect(JSON.stringify(summary)).not.toContain('RAW_RISK_MUST_NOT_BYPASS_TYPED_LIVE')
    expect(JSON.stringify(summary)).not.toContain('RAW_CANDIDATE_MUST_NOT_BYPASS_TYPED_LIVE')
    expect(await readFile(files.manifestPath, 'utf8')).toBe(manifestBefore)

    const prompt = buildFinalReportPrompt({ runId: 'run-1', runDir: files.runDir,
      summary: { total: 1, pass: 0, fail: 0, blocked: 0 }, scenarioResults: [],
      outputFile: join(files.runDir, 'final_report.md'), strategyTestRunDir: '/strategy/run' })
    for (const state of states) expect(prompt).toContain(state)
    expect(prompt).toContain('findings_summary.json` → `exploration_risk`')
    expect(prompt).toContain('source evidence and next action')
    expect(prompt).toContain('no planned coverage or verdict credit')
    expect(prompt).toContain('Missing, corrupt, or partial')
    expect(prompt).toContain('Behavioral Findings')
    expect(prompt).toContain('Product Defects — Candidate Triage')
    expect(prompt).not.toContain('RAW_RISK_MUST_NOT_BYPASS_TYPED_LIVE')

    await writeFile(join(files.runDir, 'control', 'events.jsonl'), '{"type":"forged","sequence":1}\n{"type":"forged","sequence":2}\n')
    await expect(writeFindingsSummaryArtifact(files.runDir)).resolves.toMatchObject({ exploration_risk: { availability: 'partial', total: null } })
    await writeFile(join(files.runDir, 'control', 'events.jsonl'), files.controllerBytes)
    await writeFile(join(files.runDir, 'events.jsonl'), '{"kind":"root-one"}\n{"kind":"root-two"}\n{"kind":"root-three"}\n')
    await expect(writeFindingsSummaryArtifact(files.runDir)).resolves.toMatchObject({ exploration_risk: { availability: 'available', total: states.length } })

    const foreignBudget = join(files.runDir, 'exploration', 'action-budgets', 'charter-1-999.json')
    await json(foreignBudget, { record: 'foreign-generation' })
    await json(join(files.runDir, 'reports', 'live_progress.json'), { ...files.live,
      source_versions: { ...files.live.source_versions, 'exploration_budget:charter-1': {
        path: 'exploration/action-budgets/charter-1-999.json', state: 'available', cursor: null, digest: sha256Bytes(await readFile(foreignBudget)) } } })
    await expect(writeFindingsSummaryArtifact(files.runDir)).resolves.toMatchObject({ exploration_risk: { availability: 'partial', total: null } })

    const requiredPointer = join(files.runDir, 'exploration', 'commits', 'charter-1.json')
    const requiredPointerBytes = await readFile(requiredPointer, 'utf8')
    await rm(requiredPointer)
    await json(join(files.runDir, 'reports', 'live_progress.json'), { ...files.live,
      source_versions: { ...files.live.source_versions, 'exploration_pointer:charter-1': {
        path: 'exploration/commits/charter-1.json', state: 'missing', digest: null, cursor: null } } })
    await expect(writeFindingsSummaryArtifact(files.runDir)).resolves.toMatchObject({ exploration_risk: { availability: 'partial', total: null } })
    await writeFile(requiredPointer, requiredPointerBytes)

    const evidenceTarget = join(files.runDir, 'auxiliary', 'charter-9', 'evidence', 'finding.json')
    const evidenceLink = join(files.runDir, 'auxiliary', 'charter-9', 'evidence', 'link.json')
    await symlink(evidenceTarget, evidenceLink)
    for (const ref of ['auxiliary/charter-9/evidence',
      'auxiliary/charter-9/evidence/link.json']) {
      await json(join(files.runDir, 'reports', 'live_progress.json'), { ...files.live,
        exploration_risk: { ...files.risk, records: files.risk.records.map((record, index) => (
          index === 8 ? { ...record, evidence_refs: [ref] } : record)) } })
      await expect(writeFindingsSummaryArtifact(files.runDir)).resolves.toMatchObject({
        exploration_risk: { availability: 'partial', total: null } })
    }

    const projections = [
      { ...files.live, run_identity: { run_id: 'foreign' } },
      { ...files.live, generated_at: '2000-01-01T00:00:00.000Z' },
      { ...files.live, source_versions: {} },
      { ...files.live, exploration_risk: { ...files.risk,
        status_counts: { ...files.risk.status_counts, forged: 1 } } },
      { ...files.live, exploration_risk: { ...files.risk,
        time: { ...files.risk.time, provenance: 'forged' } } },
      { ...files.live, exploration_risk: { ...files.risk,
        actions: { ...files.risk.actions, used: 25 } } },
      { ...files.live, exploration_risk: { ...files.risk, records: files.risk.records.map(
        (record, index) => index === 8 ? { ...record, evidence_refs: ['../outside.json', 7] } : record) } },
    ]
    for (const projection of projections) {
      await json(join(files.runDir, 'reports', 'live_progress.json'), projection)
      await expect(writeFindingsSummaryArtifact(files.runDir)).resolves.toMatchObject({
        exploration_risk: { availability: 'partial', total: null, status_counts: null } })
    }

    await rm(join(files.runDir, 'reports', 'live_progress.json'))
    const absent = await writeFindingsSummaryArtifact(files.runDir)
    expect(absent.exploration_risk).toMatchObject({ availability: 'unavailable',
      total: null, status_counts: null, records: [] })
    await writeFile(join(files.runDir, 'reports', 'live_progress.json'), '{broken')
    const corrupt = await writeFindingsSummaryArtifact(files.runDir)
    expect(corrupt.exploration_risk).toMatchObject({ availability: 'partial',
      total: null, status_counts: null, records: [] })
  })

  it('accepts an exact missing legacy controller as a zero cursor', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-charter-risk-legacy-'))
    await json(join(runDir, 'run.json'), { run_id: 'legacy-run' })
    await json(join(runDir, 'task.json'), { run_id: 'legacy-run', scenarios: [] })
    const source = async (name) => ({ path: name, state: 'available', cursor: null,
      digest: sha256Bytes(await readFile(join(runDir, name))) })
    const live = { schema_version: 'qbt-live-progress/v1', run_identity: { run_id: 'legacy-run' },
      generated_at: new Date().toISOString(), event_cursor: 0,
      source_versions: { run: await source('run.json'), task: await source('task.json'),
        manifest: { path: 'coverage_execution_manifest.json', state: 'missing', digest: null, cursor: null },
        controller: { path: 'control/events.jsonl', state: 'missing', digest: null, cursor: null },
        risk_journal: { path: 'exploration/risk_journal.jsonl', state: 'missing', digest: null, cursor: null } },
      exploration_risk: { availability: 'unavailable', total: null, status_counts: null,
        records: [], time: { spent_seconds: null, outstanding_reserved_seconds: null,
          refunded_seconds: null, provenance: 'unavailable' },
        actions: { used: null, limit: null, provenance: 'unavailable' } } }
    await json(join(runDir, 'reports', 'live_progress.json'), live)

    await expect(writeFindingsSummaryArtifact(runDir)).resolves.toMatchObject({
      exploration_risk: { availability: 'unavailable', total: null, status_counts: null } })
  })

  it('invalidates a resumed final report when refreshed report inputs differ', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-charter-risk-resume-'))
    const strategyDir = join(runDir, 'strategy')
    await mkdir(strategyDir, { recursive: true })
    await writeFile(join(strategyDir, 'findings.jsonl'), '')
    const task = defaultTask('run-1', join(runDir, 'plan.md'), null, {})
    task.scenarios = []
    task.stages.final_report.status = 'in_progress'
    const run = { ...defaultRun('run-1'), strategy_test_run_dir: strategyDir,
      pw_session_closed_at: '2026-09-24T00:00:00.000Z' }
    await json(join(runDir, 'task.json'), task)
    await json(join(runDir, 'run.json'), run)
    await json(join(runDir, 'findings_summary.json'), { reconciliation_status: 'reconciled',
      exploration_risk: { availability: 'available', total: 1 } })
    await writeFile(join(runDir, 'final_report.md'), '# stale report\n')

    await expect(runFinalReport({ task, run }, { runDir })).rejects.toMatchObject({
      code: 'FINAL_REPORT_INPUT_STALE' })
    await expect(readFile(join(runDir, 'final_report.md'))).rejects.toMatchObject({ code: 'ENOENT' })
  })
})
