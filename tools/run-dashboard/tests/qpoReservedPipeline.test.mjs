import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { collectRunInputs } from '../../../lib/run-trace/reportIo.mjs'
import { buildRunReport } from '../../../lib/run-trace/report.mjs'
import { buildRunDetail } from '../../../lib/run-trace/dashboard/viewModel.mjs'
import { skillProfile } from '../skillRegistry.mjs'

const T0 = '2026-07-24T08:46:16.000Z'
const T1 = '2026-07-24T08:46:20.000Z'
const ANALYZE_END = '2026-07-24T08:46:26.000Z'
const DRAFT_END = '2026-07-24T08:46:36.000Z'
const GENERATED_AT = '2026-07-24T14:00:00.000Z'
const SIMPLIFIED_STAGES = [
  'phase0', 'phase0_5', 'phase1', 'phase2', 'phase2_5', 'phase_clarification',
  'phase_v5_analyze', 'phase_v5_outline', 'phase_v5_draft', 'phase_v5_review', 'phase_v5_refactor',
  'phase4_5', 'phase5b', 'phase7',
]
const OMITTED_STAGES = ['phase3', 'phase4a', 'phase4c', 'phase4b', 'phase5a', 'phase6']
const COMPREHENSIVE_STAGES = [
  'phase0', 'phase0_5', 'phase1', 'phase2', 'phase2_5', 'phase_clarification',
  'phase3', 'phase4a', 'phase4c', 'phase4b', 'phase4_5',
  'phase5a', 'phase5b', 'phase6', 'phase7',
]

const stageLine = (stage, lifecycle, ts) => JSON.stringify({
  schema_version: 1, kind: 'stage', ts, run_id: null, stage, attempt: 1, lifecycle, reason: null, error: null,
})
const costLine = (stage, kind, lifecycle, timestamp) => JSON.stringify({
  kind, stage, attempt: 1, timestamp, lifecycle,
})

const tempDirs = []

function seedRun({ generator, extraCost = [], extraTrace = [] } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'qpo-reserved-'))
  tempDirs.push(root)
  const runDir = join(root, 'output', 'qa-plan-orchestrator', 'BCIN-8194', 'runs', '20260724T084616Z-v5wall')
  mkdirSync(runDir, { recursive: true })
  const run = { run_key: '20260724T084616Z-v5wall', started_at: T0, finalized_at: T1 }
  if (generator !== undefined) run.generator = generator
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(run), 'utf8')
  writeFileSync(join(runDir, 'cost_events.jsonl'), [
    costLine('phase0', 'start', 'open', T0),
    costLine('phase0', 'end', 'close', T1),
    ...extraCost,
  ].join('\n') + '\n', 'utf8')
  writeFileSync(join(runDir, 'trace.jsonl'), [
    stageLine('phase0', 'open', T0),
    stageLine('phase0', 'close', T1),
    ...extraTrace,
  ].join('\n') + '\n', 'utf8')
  return runDir
}

function recompute(runDir) {
  const profile = skillProfile('qa-plan-orchestrator')
  const inputs = collectRunInputs(runDir)
  const pipeline = profile.pipelineForRun(inputs.runJson)
  const report = buildRunReport({ ...inputs, pipeline, generatedAt: GENERATED_AT })
  return { report, detail: buildRunDetail({ report, phaseNotes: profile.phaseNotes }) }
}

afterEach(() => tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))

describe('qa-plan-orchestrator reserved pipeline', () => {
  it('reserves v5 generate rows and their wall time on a simplified run', () => {
    const runDir = seedRun({
      generator: 'simplified',
      extraCost: [
        costLine('phase_v5_analyze', 'start', 'open', T1),
        costLine('phase_v5_analyze', 'end', 'close', ANALYZE_END),
        costLine('phase_v5_draft', 'start', 'open', ANALYZE_END),
        costLine('phase_v5_draft', 'end', 'close', DRAFT_END),
      ],
      extraTrace: [
        stageLine('phase_v5_analyze', 'open', T1),
        stageLine('phase_v5_analyze', 'close', ANALYZE_END),
        stageLine('phase_v5_draft', 'open', ANALYZE_END),
        stageLine('phase_v5_draft', 'close', DRAFT_END),
      ],
    })

    const { report, detail } = recompute(runDir)
    const stages = report.stages.map((row) => row.stage)
    expect(stages).toEqual(SIMPLIFIED_STAGES)
    for (const omitted of OMITTED_STAGES) expect(stages).not.toContain(omitted)
    expect(report.stages.find((row) => row.stage === 'phase_v5_review').outcome).toBe('not_run')
    expect(report.stages.find((row) => row.stage === 'phase_v5_refactor').outcome).toBe('not_run')

    const analyze = detail.phases.find((row) => row.stage === 'phase_v5_analyze')
    const draft = detail.phases.find((row) => row.stage === 'phase_v5_draft')
    const review = detail.phases.find((row) => row.stage === 'phase_v5_review')
    expect(analyze.wall_time_ms).toBe(6_000)
    expect(draft.wall_time_ms).toBe(10_000)
    expect(review.wall_time_ms).toBe(0)
    expect(review.disposition).toBe('not_run')
  })

  it('keeps the fifteen Current QPO rows when the stamp is absent', () => {
    const { report } = recompute(seedRun({}))
    expect(report.stages.map((row) => row.stage)).toEqual(COMPREHENSIVE_STAGES)
  })
})
