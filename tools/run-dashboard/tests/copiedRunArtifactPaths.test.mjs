// Dashboard-visible loop for a run directory copied off a Grok clone.
//
// No HTTP: collectRunInputs (events.jsonl) → buildRunReport → scanRunDir →
// buildRunDetail. Exact-path merge of ledger vs scan is what painted ~963
// missing_declared_artifact rows when io.path still named the clone.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildIoRecord, buildStageRecord } from '../../../lib/run-trace/events.mjs'
import { collectRunInputs } from '../../../lib/run-trace/reportIo.mjs'
import { buildRunReport } from '../../../lib/run-trace/report.mjs'
import { rebaseRunScopedTree } from '../../../lib/run-trace/rebaseRunScopedPaths.mjs'
import { buildRunDetail } from '../../../lib/run-trace/dashboard/viewModel.mjs'
import { scanRunDir } from '../runDirScan.mjs'

const T0 = '2026-08-17T05:07:07.000Z'
const T1 = '2026-08-17T05:08:00.000Z'
const GENERATED_AT = '2026-08-17T06:00:00.000Z'
const RUN_ID = '20260817T050707Z-24a6b8f8'
const REL = 'context/lane_account_selection.json'
const PIPELINE = Object.freeze([{ gate: 'execution', stage: 'execution', index: 0 }])
const jsonl = (rows) => rows.map((row) => JSON.stringify(row)).join('\n') + '\n'

let root

function seedCopiedQbtRun() {
  const runDir = join(root, 'output', 'qa-browser-test', 'BCIN-9122', 'runs', RUN_ID)
  const cloneRunDir = join(root, '.grok', 'worktrees', 'repository-qa-skills', '2026-08-17-eabc6623',
    'output', 'qa-browser-test', 'BCIN-9122', 'runs', RUN_ID)
  mkdirSync(join(runDir, 'context'), { recursive: true })
  const body = '{"lane":"account_selection"}\n'
  writeFileSync(join(runDir, REL), body, 'utf8')
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_id: 'BCIN-9122', started_at: T0, finalized_at: T1,
  }), 'utf8')
  const stage = { runId: RUN_ID, stage: 'execution', attempt: 1, timestamp: T0 }
  writeFileSync(join(runDir, 'trace.jsonl'), jsonl([
    buildStageRecord({ ...stage, lifecycle: 'open' }),
    buildIoRecord({
      ...stage, timestamp: T1, direction: 'out', path: join(cloneRunDir, REL),
      declared: true, present: true, bytes: body.length,
    }),
    buildStageRecord({ ...stage, timestamp: T1, lifecycle: 'close' }),
  ]), 'utf8')
  writeFileSync(join(runDir, 'events.jsonl'), jsonl([
    { kind: 'start', stage: 'execution', attempt: 1, timestamp: T0, lifecycle: 'open' },
    { kind: 'end', stage: 'execution', attempt: 1, timestamp: T1, lifecycle: 'close' },
  ]), 'utf8')
  return { runDir, clonePrefix: cloneRunDir, body }
}

beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'copied-run-artifacts-')) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('copied run artifact paths', () => {
  it('treats a copied declared artifact as on disk, not as missing_declared_artifact', () => {
    const { runDir, clonePrefix } = seedCopiedQbtRun()
    const traceBefore = readFileSync(join(runDir, 'trace.jsonl'), 'utf8')
    const inputs = collectRunInputs(runDir, { costEventsFilename: 'events.jsonl' })
    const report = buildRunReport({ ...inputs, pipeline: PIPELINE, generatedAt: GENERATED_AT })
    const detail = buildRunDetail({ report, scanned: scanRunDir(runDir) })
    const artifact = detail.artifacts.find((row) => row.origin === 'declared' && row.path.endsWith(`/${REL}`))
    const missingDeclared = detail.completeness.violations.filter((row) => (
      row.type === 'missing_declared_artifact'
      && (String(row.detail).includes(clonePrefix) || String(row.detail).includes(REL))
    ))

    expect(artifact).toMatchObject({ on_disk: true, missing: false })
    expect(artifact.path.startsWith(runDir)).toBe(true)
    expect(missingDeclared).toEqual([])
    expect(readFileSync(join(runDir, 'trace.jsonl'), 'utf8')).toBe(traceBefore)
  })

  it('still reports a declared artifact that was not copied onto disk', () => {
    const { runDir, clonePrefix } = seedCopiedQbtRun()
    rmSync(join(runDir, REL))
    const inputs = collectRunInputs(runDir, { costEventsFilename: 'events.jsonl' })
    const report = buildRunReport({ ...inputs, pipeline: PIPELINE, generatedAt: GENERATED_AT })
    const detail = buildRunDetail({ report, scanned: scanRunDir(runDir) })
    const artifact = detail.artifacts.find((row) => row.origin === 'declared' && row.path.endsWith(`/${REL}`))
    const missingDeclared = detail.completeness.violations.filter((row) => row.type === 'missing_declared_artifact')

    expect(artifact).toMatchObject({ on_disk: false, missing: true })
    expect(artifact.path).toBe(join(runDir, REL))
    expect(missingDeclared).toHaveLength(1)
    expect(missingDeclared[0].detail).toContain(join(runDir, REL))
    expect(missingDeclared[0].detail).not.toContain(clonePrefix)
  })

  it('merges a copied committed report whose artifact paths still name the clone', () => {
    const { runDir, clonePrefix } = seedCopiedQbtRun()
    const committed = {
      completeness: { verdict: 'pass', evaluated: true, reason: null, violations: [] },
      artifacts: [{
        path: join(clonePrefix, REL),
        declared: true,
        present: true,
        bytes: 32,
        directions: ['out'],
        touched_by: [{ key: 'execution::1', direction: 'out', ts: T1 }],
      }],
      stages: [],
      metrics: {},
    }
    const report = rebaseRunScopedTree({ value: committed, runDir, runId: RUN_ID })
    const detail = buildRunDetail({ report, scanned: scanRunDir(runDir) })
    const artifact = detail.artifacts.find((row) => row.origin === 'declared' && row.path.endsWith(`/${REL}`))
    const missingDeclared = (detail.completeness.violations || [])
      .filter((row) => row.type === 'missing_declared_artifact')

    expect(artifact).toMatchObject({ on_disk: true, missing: false })
    expect(artifact.path).toBe(join(runDir, REL))
    expect(missingDeclared).toEqual([])
  })
})
