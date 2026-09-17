// qbt-campaign-report-io/v1 (S5.3) — collecting a feature's runs off disk, the in-memory
// `current` override (XS-1), and the never-throwing best-effort writer.
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  collectCampaignInputs,
  writeCampaignReport,
  writeCampaignReportBestEffort,
} from '../../lib/run-reporting/campaignReportIo.mjs'
import { buildCampaignReport } from '../../lib/run-reporting/campaignReport.mjs'
import {
  seedCampaignFeature, LEGACY_DIR, RUN_A, RUN_B, RUN_BROKEN, RUN_C, SHA_A, SHA_B, U1, U2, U3,
} from './helpers/seedCampaignFeature.mjs'

const GENERATED_AT = '2026-09-17T04:00:00.000Z'
const cleanups = []
afterEach(() => {
  while (cleanups.length > 0) rmSync(cleanups.pop(), { recursive: true, force: true })
  vi.restoreAllMocks()
})

async function seeded() {
  const fixture = await seedCampaignFeature()
  cleanups.push(fixture.tmp)
  return fixture
}

describe('collectCampaignInputs', () => {
  it('collectCampaignInputs reads every runs/ dir, classifies invalidation, falls back to meta.json for a unit instant, skips an unreadable task.json with state_unreadable and appends feature-level legacy dirs', async () => {
    const { featureRoot } = await seeded()
    const inputs = await collectCampaignInputs(featureRoot)

    expect(inputs.runs.map((r) => r.run_id)).toEqual([RUN_A, RUN_B, RUN_C])
    expect(inputs.skippedRuns).toEqual([{ run_id: RUN_BROKEN, reason: 'state_unreadable' }])
    expect(inputs.legacyRows.map((r) => [r.dir_name, r.location, r.state])).toEqual([[LEGACY_DIR, 'feature', 'invalidated_legacy']])

    const [a, b, c] = inputs.runs
    expect(a.classification.state).toBe('active')
    expect(b.classification.state).toBe('active')
    expect(c.classification).toMatchObject({ state: 'invalidated', source: 'marker' })
    expect(a.plan_sha256).toBe(SHA_A)
    expect(c.plan_sha256).toBe(SHA_B)
    expect(a.results.map((r) => [r.scenario_id, r.status])).toEqual([[U1, 'pass'], [U2, 'fail']])
    expect(a.scope.segments).toHaveLength(1)
    expect(b.scope.segments.map((s) => s.added_ids)).toEqual([[U1], [U3]])
    expect(a.manifest.coverage_contract_version).toBe(2)
    expect(a.task.status).toBe('completed')
    expect(b.task.status).toBe('in_progress')
    expect(b.run.finalized_at).toBeNull()
    // meta.json's completed_at wins over orchestrator_completed_at; result-carried instants
    // are not duplicated here (the model reads result.completed_at first).
    expect(b.unit_completed_at).toEqual({ [U3]: '2026-09-17T02:30:00.000Z' })

    const model = buildCampaignReport({ featureKey: 'BCIN-S5', ...inputs, generatedAt: GENERATED_AT })
    expect(model.scenarios.map((s) => [s.family_key, s.latest_status, s.provenance.run_id, s.provenance.segment, s.provenance.completed_at])).toEqual([
      ['scenario-01', 'pass', RUN_B, 1, '2026-09-17T02:10:00.000Z'],
      ['scenario-02', 'fail', RUN_A, 1, '2026-09-17T01:11:00.000Z'],
      ['scenario-03', 'blocked', RUN_B, 2, '2026-09-17T02:30:00.000Z'],
    ])
    expect(model.invalidated_runs.map((r) => r.run_id)).toEqual([RUN_C, LEGACY_DIR])
    expect(model.skipped_runs).toEqual([{ run_id: RUN_BROKEN, reason: 'state_unreadable' }])
  })

  it('collectCampaignInputs prefers the in-memory current task and run for the named run dir over the disk copies', async () => {
    const { featureRoot, runDirB } = await seeded()
    const disk = await collectCampaignInputs(featureRoot)
    expect(disk.runs[1].task.status).toBe('in_progress')

    const completedTask = { ...disk.runs[1].task, status: 'completed' }
    const completedRun = { ...disk.runs[1].run, finalized_at: '2026-09-17T02:40:00.000Z' }
    const withCurrent = await collectCampaignInputs(featureRoot, {
      current: { runDir: runDirB, task: completedTask, run: completedRun },
    })
    expect(withCurrent.runs[1].task.status).toBe('completed')
    expect(withCurrent.runs[1].run.finalized_at).toBe('2026-09-17T02:40:00.000Z')
    expect(withCurrent.runs[1].classification.state).toBe('active')
    expect(withCurrent.runs[0].task.status).toBe('completed')
    // Disk is untouched — the override is read-side only.
    expect(JSON.parse(readFileSync(join(runDirB, 'task.json'), 'utf8')).status).toBe('in_progress')

    const model = buildCampaignReport({ featureKey: 'BCIN-S5', ...withCurrent, generatedAt: GENERATED_AT })
    expect(model.runs[1]).toMatchObject({ run_id: RUN_B, task_status: 'completed', finalized_at: '2026-09-17T02:40:00.000Z' })

    // An in-memory invalidation stamp classifies the run out of the active set the same way.
    const stamped = await collectCampaignInputs(featureRoot, {
      current: {
        runDir: runDirB,
        task: { ...completedTask, status: 'invalidated' },
        run: { ...completedRun, invalidated: { at: 'x', reason: 'r', sha256: 'ab', reason_file: 'reason.md' } },
      },
    })
    expect(stamped.runs[1].classification).toMatchObject({ state: 'invalidated', source: 'marker' })
  })

  it('reports runs_unreadable when runs/ is not a directory and an empty feature as empty tables', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'qbt-s5-campaign-empty-'))
    cleanups.push(tmp)
    const empty = await collectCampaignInputs(join(tmp, 'EMPTY'))
    expect(empty).toEqual({ runs: [], legacyRows: [], skippedRuns: [] })
    const model = buildCampaignReport({ featureKey: 'EMPTY', ...empty, generatedAt: GENERATED_AT })
    expect(model.scenarios).toEqual([])
  })
})

describe('writeCampaignReport / writeCampaignReportBestEffort', () => {
  it('writeCampaignReport writes campaign_report.json then campaign_report.md at the feature root and writeCampaignReportBestEffort never throws on a dir outside runs/', async () => {
    const { featureRoot, tmp } = await seeded()
    const inputs = await collectCampaignInputs(featureRoot)
    const model = buildCampaignReport({ featureKey: 'BCIN-S5', ...inputs, generatedAt: GENERATED_AT })
    const written = await writeCampaignReport(featureRoot, model)
    expect(written).toEqual({ path: join(featureRoot, 'campaign_report.md') })
    const json = JSON.parse(readFileSync(join(featureRoot, 'campaign_report.json'), 'utf8'))
    expect(json).toEqual(model)
    const md = readFileSync(join(featureRoot, 'campaign_report.md'), 'utf8')
    expect(md).toMatch(/^# Campaign report — BCIN-S5$/m)
    expect(md).toContain(`| scenario-02 | Save As overwrite | fail | ${RUN_A} · segment 1 |`)
    expect(md).toContain(`- ${RUN_BROKEN} — state_unreadable`)
    // .json is published before .md, so the markdown is never newer than its model.
    expect(statSync(join(featureRoot, 'campaign_report.json')).mtimeMs)
      .toBeLessThanOrEqual(statSync(join(featureRoot, 'campaign_report.md')).mtimeMs)

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const outside = join(tmp, 'not-a-run')
    await expect(writeCampaignReportBestEffort({ runDir: outside })).resolves.toEqual({ written: false, reason: 'not_under_runs' })
    expect(warn).not.toHaveBeenCalled()
    expect(existsSync(join(tmp, 'campaign_report.md'))).toBe(false)
  })

  it('writeCampaignReportBestEffort writes for a run under runs/ with the in-memory current state, and turns any failure into one warn line without throwing', async () => {
    const { featureRoot, runDirB } = await seeded()
    const disk = await collectCampaignInputs(featureRoot)
    const current = {
      runDir: runDirB,
      task: { ...disk.runs[1].task, status: 'completed' },
      run: { ...disk.runs[1].run, finalized_at: '2026-09-17T02:40:00.000Z' },
    }
    const ok = await writeCampaignReportBestEffort({ runDir: runDirB, current })
    expect(ok).toEqual({ written: true, path: join(featureRoot, 'campaign_report.md') })
    const json = JSON.parse(readFileSync(join(featureRoot, 'campaign_report.json'), 'utf8'))
    expect(json.runs.find((r) => r.run_id === RUN_B)).toMatchObject({ task_status: 'completed', finalized_at: '2026-09-17T02:40:00.000Z' })
    expect(typeof json.generated_at).toBe('string')

    // Make the feature root unwritable by putting a FILE where campaign_report.json's
    // temp file must be renamed over a directory: point the run at a runs/ dir whose
    // feature root cannot take the write.
    const blockedRoot = mkdtempSync(join(tmpdir(), 'qbt-s5-campaign-blocked-'))
    cleanups.push(blockedRoot)
    const blockedRun = join(blockedRoot, 'FEAT', 'runs', RUN_A)
    const { mkdirSync, writeFileSync } = await import('node:fs')
    mkdirSync(blockedRun, { recursive: true })
    writeFileSync(join(blockedRun, 'task.json'), JSON.stringify({ status: 'completed', scenarios: [] }))
    writeFileSync(join(blockedRun, 'run.json'), JSON.stringify({ started_at: 'x' }))
    mkdirSync(join(blockedRoot, 'FEAT', 'campaign_report.json'), { recursive: true })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const failed = await writeCampaignReportBestEffort({ runDir: blockedRun })
    expect(failed.written).toBe(false)
    expect(typeof failed.reason).toBe('string')
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toMatch(/^campaign_report skipped: /)
  })
})
