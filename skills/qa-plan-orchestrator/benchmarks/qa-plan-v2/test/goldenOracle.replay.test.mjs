import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  loadCalibrationReplaySets,
  buildCalibrationReplayManifest,
} from '../lib/goldenOracle.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const RUBRIC_PATH = join(__dirname, '..', 'perPhase', 'graderPrompts', 'goldenOracle.md')
const NEG_CONTROL = 'Marketing Analytics > Dashboard Widgets > unrelated marketing dashboard'

describe('loadCalibrationReplaySets', () => {
  it('composes the feature set (with plan_snapshot) + the rubric-level rule-3 set', async () => {
    const sets = await loadCalibrationReplaySets('BCIN-8337')
    expect(sets).not.toBeNull()
    expect(sets.map((s) => s.key)).toEqual(['feature', 'rule3'])
    expect(sets[0].plan_snapshot).toBe('BCIN-8337.plan-snapshot.md')
    expect(sets[1].plan_snapshot).toBe('rubric-rule3.plan-snapshot.md')
    expect(sets[1].rubric_version).toBe('v3')
  })

  it('returns null for a feature with no calibration set (calibration stays opt-in)', async () => {
    expect(await loadCalibrationReplaySets('DOES-NOT-EXIST')).toBeNull()
  })

  it('the composed union leaf keys are globally unique', async () => {
    const sets = await loadCalibrationReplaySets('BCIN-8337')
    const leaves = sets.flatMap((s) => s.labels.map((l) => l.leaf))
    expect(new Set(leaves).size).toBe(leaves.length)
  })
})

describe('buildCalibrationReplayManifest', () => {
  let runDir
  afterEach(() => { if (runDir) rmSync(runDir, { recursive: true, force: true }) })

  it('emits one request per pinned snapshot; the feature request targets the baseline snapshot AND its leaf set includes the negative control', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'golden-oracle-replay-'))
    const rubricTemplate = readFileSync(RUBRIC_PATH, 'utf8')
    const calibrationSets = await loadCalibrationReplaySets('BCIN-8337')

    const replay = await buildCalibrationReplayManifest({
      runDir, rubricVersion: 'v3', judgeModel: 'claude-test-model', rubricTemplate, calibrationSets,
    })

    expect(replay.manifestPath).toBe(join(runDir, 'eval', 'golden_oracle_calibration_replay_manifest.json'))
    expect(replay.requests.map((r) => r.key)).toEqual(['feature', 'rule3'])
    expect(replay.requests[0].outputFile).toBe(join(runDir, 'eval', 'golden_oracle_calibration_replay_feature_result.json'))
    expect(replay.requests[1].outputFile).toBe(join(runDir, 'eval', 'golden_oracle_calibration_replay_rule3_result.json'))

    const manifest = JSON.parse(readFileSync(replay.manifestPath, 'utf8'))
    expect(manifest.rubric_version).toBe('v3')
    expect(manifest.judge_model_id).toBe('claude-test-model')
    expect(manifest.requests).toHaveLength(2)

    const featureTask = manifest.requests[0].openclaw.args.task
    expect(featureTask).toContain('RPT_AttrColSort_Multi')  // the pinned baseline snapshot text
    expect(featureTask).toContain(NEG_CONTROL)               // the injected negative control leaf

    const rule3Task = manifest.requests[1].openclaw.args.task
    expect(rule3Task).toContain('- Iterates: chart-type = Bar; Line; Pie')
    expect(rule3Task).toContain('Chart Rendering > chart type > Bar')

    // RD-Q3: the rubric permanently gains {{repeated_branches}}; the replay
    // fillRubric defaults it to [] (a semantic no-op the judge reads as "no
    // binding constraints supplied"), and the token never survives unreplaced.
    expect(featureTask).toContain('REPEATED_BRANCHES: []')
    expect(featureTask).not.toContain('{{repeated_branches}}')
    expect(rule3Task).toContain('REPEATED_BRANCHES: []')

    expect(manifest.requests[0].openclaw.args.output_file).toBe(replay.requests[0].outputFile)
  })

  it('returns an empty manifest for a null calibration set (uncalibrated feature)', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'golden-oracle-replay-'))
    const replay = await buildCalibrationReplayManifest({
      runDir, rubricVersion: 'v3', judgeModel: null, rubricTemplate: 'x', calibrationSets: null,
    })
    expect(replay).toEqual({ manifestPath: null, requests: [] })
  })
})
