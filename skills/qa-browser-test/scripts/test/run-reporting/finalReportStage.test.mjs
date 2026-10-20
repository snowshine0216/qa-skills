import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeFindingsSummaryArtifact } from '../../lib/run-reporting/findingsSummaryArtifact.mjs'
import { formatFindingsSummary } from '../../lib/unit-commit/findingsSummary.mjs'

describe('final report findings artifact', () => {
  it('persists the exact structured account used by the Markdown projection', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'final-findings-'))
    const strategyDir = join(runDir, 'strategy-test')
    mkdirSync(join(runDir, 'scenarios/scenario-01'), { recursive: true })
    mkdirSync(strategyDir, { recursive: true })
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ strategy_test_run_dir: strategyDir }))
    writeFileSync(join(runDir, 'scenarios/scenario-01/meta.json'), JSON.stringify({
      scenario_id: 'scenario-01', findings_captured: 1,
    }))
    writeFileSync(join(runDir, 'scenarios/scenario-01/findings.jsonl'), JSON.stringify({
      unit_id: 'scenario-01', type: 'selector', finding: 'stable row selector',
    }) + '\n')
    writeFileSync(join(strategyDir, 'findings.jsonl'), JSON.stringify({
      unit_id: 'scenario-01', type: 'selector', finding: 'stable row selector',
    }) + '\n')
    try {
      const summary = await writeFindingsSummaryArtifact(runDir)
      const disk = JSON.parse(readFileSync(join(runDir, 'findings_summary.json'), 'utf8'))
      expect(disk).toEqual(summary)
      expect(summary).toMatchObject({ total: 1, attributed_count: 1, reconciliation_status: 'reconciled' })
      expect(formatFindingsSummary(summary)).toContain('Total findings captured (consolidated): 1')
      expect(formatFindingsSummary(summary)).toContain('| scenario-01 | scenario | selector | 1 |')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('persists malformed authoritative JSONL as an explicit reconciliation failure', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'final-findings-malformed-'))
    const strategyDir = join(runDir, 'strategy-test')
    mkdirSync(strategyDir, { recursive: true })
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ strategy_test_run_dir: strategyDir }))
    writeFileSync(join(strategyDir, 'findings.jsonl'), '{not valid json}\n')
    try {
      const summary = await writeFindingsSummaryArtifact(runDir)
      expect(summary).toMatchObject({
        total: 0,
        authoritative_input_status: 'malformed',
        reconciliation_status: 'authoritative_input_malformed',
      })
      expect(summary.reconciliation_errors[0]).toMatch(/line 1/i)
      expect(formatFindingsSummary(summary)).not.toContain('0 findings captured')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('persists an unreadable authoritative input as an explicit reconciliation failure', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'final-findings-unreadable-'))
    const strategyDir = join(runDir, 'strategy-test')
    mkdirSync(strategyDir, { recursive: true })
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ strategy_test_run_dir: strategyDir }))
    try {
      const readText = async () => {
        const error = new Error('permission denied')
        error.code = 'EACCES'
        throw error
      }
      const summary = await writeFindingsSummaryArtifact(runDir, { readText })
      expect(summary).toMatchObject({
        total: 0,
        authoritative_input_status: 'unreadable',
        reconciliation_status: 'authoritative_input_unreadable',
      })
      expect(summary.reconciliation_errors[0]).toMatch(/EACCES/)
      expect(formatFindingsSummary(summary)).not.toContain('0 findings captured')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

it('does not close a cached completed A report after a published presentation requires replay', async () => {
  const { seedCompletedProseFixture } = await import('../progress-tracking/proseLifecycle.fixtures.mjs')
  const { initializeProgressStore } = await import('../../lib/progress-tracking/progressStore.mjs')
  const { checkpointGenerationFingerprint, publishCheckpointGeneration } = await import('../../lib/progress-tracking/presentationPublication.mjs')
  const { runFinalReport } = await import('../../lib/run-reporting/finalReportStage.mjs')
  const { mkdtemp, readFile, rm } = await import('node:fs/promises')
  const root = await mkdtemp(join(tmpdir(), 'prose-report-replay-')), runDir = join(root, 'live'), candidate = join(root, 'candidate')
  try {
    const { A } = await seedCompletedProseFixture(runDir)
    const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'))
    const run = { ...JSON.parse(await readFile(join(runDir, 'run.json'), 'utf8')), pw_session_closed_at: 'synthetic' }
    const B = { ...A, checkpointPresentation: { ...A.checkpointPresentation, entries: A.checkpointPresentation.entries.map((e) => ({ ...e, text: `${e.text} Confirm once.` })) } }
    await initializeProgressStore(candidate, B)
    await publishCheckpointGeneration(runDir, { stagedDirectory: join(candidate, 'test_progress'), expectedCurrentGeneration: await checkpointGenerationFingerprint(join(runDir, 'test_progress')), validationContext: B, archiveDirectory: join(runDir, 'archive/B') })
    await expect(runFinalReport({ task, run }, { runDir })).rejects.toMatchObject({ code: 'FINAL_REPORT_INPUT_STALE' })
    expect(await readFile(join(runDir, 'final_report.md'), 'utf8')).toBe('Immutable historical A report\n')
  } finally { await rm(root, { recursive: true, force: true }) }
})

it('requires fresh approval and never consumes the previous report as a new publication result', async () => {
  const { seedCompletedProseFixture, approveProseFixture } = await import('../progress-tracking/proseLifecycle.fixtures.mjs')
  const { initializeProgressStore, mutateProgressUnit } = await import('../../lib/progress-tracking/progressStore.mjs')
  const { checkpointGenerationFingerprint, publishCheckpointGeneration } = await import('../../lib/progress-tracking/presentationPublication.mjs')
  const { runFinalReport } = await import('../../lib/run-reporting/finalReportStage.mjs')
  const { mkdtemp, readFile, writeFile, access, rm } = await import('node:fs/promises')
  const { sha256Bytes } = await import('../../../../../lib/canonical-json.mjs')
  const root = await mkdtemp(join(tmpdir(), 'prose-report-artifact-')), runDir = join(root, 'live'), candidate = join(root, 'candidate')
  const load = async () => ({ task: JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8')), run: { ...JSON.parse(await readFile(join(runDir, 'run.json'), 'utf8')), pw_session_closed_at: 'synthetic' }, taskPath: join(runDir, 'task.json'), runPath: join(runDir, 'run.json') })
  try {
    const { A } = await seedCompletedProseFixture(runDir)
    await initializeProgressStore(candidate, A)
    await mutateProgressUnit(candidate, A.coverageManifest.execution_units[0].id, 'planner', (text) => text.replace('natural language instruction', 'Generation B preparation'), A)
    await publishCheckpointGeneration(runDir, { stagedDirectory: join(candidate, 'test_progress'), expectedCurrentGeneration: await checkpointGenerationFingerprint(join(runDir, 'test_progress')), validationContext: A, archiveDirectory: join(runDir, 'archive/B') })
    await expect(runFinalReport(await load(), { runDir })).rejects.toMatchObject({ code: 'FINAL_REPORT_INPUT_STALE' })
    expect(await readFile(join(runDir, 'final_report.md'), 'utf8')).toBe('Immutable historical A report\n')
    const current = await load()
    const task = { ...current.task, stages: { ...current.task.stages, execution: { status: 'completed' }, user_plan_approval: { status: 'completed' } } }
    await approveProseFixture(runDir, A, task)
    await expect(runFinalReport(await load(), { runDir })).rejects.toMatchObject({ type: 'SpawnSignal' })
    await expect(access(join(runDir, 'final_report.md'))).rejects.toMatchObject({ code: 'ENOENT' })
    const hash = sha256Bytes('Immutable historical A report\n')
    expect(await readFile(join(runDir, 'derived', `final_report.${hash}.md`), 'utf8')).toBe('Immutable historical A report\n')
    const waiting = await load()
    expect(waiting.task.final_report_checkpoint_publication_id).toBe(waiting.task.checkpoint_publication_id)
    await expect(runFinalReport(waiting, { runDir })).rejects.toMatchObject({ type: 'SpawnSignal' })
    expect((await load()).task.stages.final_report.status).toBe('in_progress')
    await writeFile(join(runDir, 'final_report.md'), 'Current B report\n')
    const finished = await runFinalReport(await load(), { runDir })
    expect(finished.task.stages.final_report.status).toBe('completed')
  } finally { await rm(root, { recursive: true, force: true }) }
})
