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

  const EXPECTED_TRIAL_IDS = [
    'trial-1-feature', 'trial-1-rule3',
    'trial-2-feature', 'trial-2-rule3',
    'trial-3-feature', 'trial-3-rule3',
  ]

  it('emits six trial-major/set-minor requests (3 trials x {feature, rule3}); the feature trials target the baseline snapshot AND their leaf set includes the negative control', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'golden-oracle-replay-'))
    const rubricTemplate = readFileSync(RUBRIC_PATH, 'utf8')
    const calibrationSets = await loadCalibrationReplaySets('BCIN-8337')

    const replay = await buildCalibrationReplayManifest({
      runDir, rubricVersion: 'v3', judgeModel: 'claude-test-model', rubricTemplate, calibrationSets,
    })

    expect(replay.manifestPath).toBe(join(runDir, 'eval', 'golden_oracle_calibration_replay_manifest.json'))
    expect(replay.dispatchReceiptPath).toBe(join(runDir, 'eval', 'golden_oracle_calibration_dispatch_receipt.json'))

    // Task 4 (design §5.2): stable ids, trial-major/set-minor deterministic order.
    expect(replay.requests.map((r) => r.request_id)).toEqual(EXPECTED_TRIAL_IDS)
    expect(replay.requests.map((r) => r.trial)).toEqual([1, 1, 2, 2, 3, 3])
    expect(replay.requests.map((r) => r.set_key)).toEqual(['feature', 'rule3', 'feature', 'rule3', 'feature', 'rule3'])
    // `key` retained as a back-compat alias for `set_key`.
    expect(replay.requests.map((r) => r.key)).toEqual(replay.requests.map((r) => r.set_key))
    expect(replay.requests[0].leaves).toEqual(calibrationSets[0].labels.map((l) => l.leaf))

    // Unique, non-colliding per-trial result paths.
    const outputFiles = replay.requests.map((r) => r.outputFile)
    expect(new Set(outputFiles).size).toBe(outputFiles.length)
    expect(replay.requests[0].outputFile).toBe(join(runDir, 'eval', 'golden_oracle_calibration_replay_trial-1_feature_result.json'))
    expect(replay.requests[1].outputFile).toBe(join(runDir, 'eval', 'golden_oracle_calibration_replay_trial-1_rule3_result.json'))
    expect(replay.requests[4].outputFile).toBe(join(runDir, 'eval', 'golden_oracle_calibration_replay_trial-3_feature_result.json'))
    expect(replay.requests[5].outputFile).toBe(join(runDir, 'eval', 'golden_oracle_calibration_replay_trial-3_rule3_result.json'))

    const manifest = JSON.parse(readFileSync(replay.manifestPath, 'utf8'))
    expect(manifest.schema_version).toBe(2)
    expect(manifest.rubric_version).toBe('v3')
    expect(manifest.judge_model_id).toBe('claude-test-model')
    expect(manifest.dispatch_receipt_path).toBe(replay.dispatchReceiptPath)
    expect(manifest.requests).toHaveLength(6)
    expect(manifest.requests.map((r) => r.request_id)).toEqual(EXPECTED_TRIAL_IDS)
    expect(manifest.requests.map((r) => r.trial)).toEqual([1, 1, 2, 2, 3, 3])
    expect(manifest.requests.map((r) => r.set_key)).toEqual(['feature', 'rule3', 'feature', 'rule3', 'feature', 'rule3'])

    const featureTrial1Task = manifest.requests[0].dispatch.args.task
    const featureTrial2Task = manifest.requests[2].dispatch.args.task
    const featureTrial3Task = manifest.requests[4].dispatch.args.task
    expect(featureTrial1Task).toContain('RPT_AttrColSort_Multi')  // the pinned baseline snapshot text
    expect(featureTrial1Task).toContain(NEG_CONTROL)               // the injected negative control leaf
    // Every trial for the same set renders the SAME prompt contract — trial
    // number/output path never alter the rendered task (design §5.2).
    expect(featureTrial2Task).toBe(featureTrial1Task)
    expect(featureTrial3Task).toBe(featureTrial1Task)

    const rule3Trial1Task = manifest.requests[1].dispatch.args.task
    const rule3Trial2Task = manifest.requests[3].dispatch.args.task
    const rule3Trial3Task = manifest.requests[5].dispatch.args.task
    expect(rule3Trial1Task).toContain('- Iterates: chart-type = Bar; Line; Pie')
    expect(rule3Trial1Task).toContain('Chart Rendering > chart type > Bar')
    expect(rule3Trial2Task).toBe(rule3Trial1Task)
    expect(rule3Trial3Task).toBe(rule3Trial1Task)

    // RD-Q3: the rubric permanently gains {{repeated_branches}}; the replay
    // fillRubric defaults it to [] (a semantic no-op the judge reads as "no
    // binding constraints supplied"), and the token never survives unreplaced.
    expect(featureTrial1Task).toContain('REPEATED_BRANCHES: []')
    expect(featureTrial1Task).not.toContain('{{repeated_branches}}')
    expect(rule3Trial1Task).toContain('REPEATED_BRANCHES: []')

    expect(manifest.requests[0].dispatch.args.output_file).toBe(replay.requests[0].outputFile)
  })

  it('a feature-only calibration set (no rule3) emits exactly 3 requests, ids trial-N-feature', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'golden-oracle-replay-'))
    const rubricTemplate = readFileSync(RUBRIC_PATH, 'utf8')
    const allSets = await loadCalibrationReplaySets('BCIN-8337')
    const featureOnly = allSets.filter((s) => s.key === 'feature')

    const replay = await buildCalibrationReplayManifest({
      runDir, rubricVersion: 'v3', judgeModel: 'claude-test-model', rubricTemplate, calibrationSets: featureOnly,
    })

    expect(replay.requests.map((r) => r.request_id)).toEqual(['trial-1-feature', 'trial-2-feature', 'trial-3-feature'])
    expect(replay.requests.map((r) => r.set_key)).toEqual(['feature', 'feature', 'feature'])
    expect(replay.requests.map((r) => r.trial)).toEqual([1, 2, 3])

    const outputFiles = replay.requests.map((r) => r.outputFile)
    expect(new Set(outputFiles).size).toBe(outputFiles.length)
  })

  it('returns an empty manifest for a null calibration set (uncalibrated feature)', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'golden-oracle-replay-'))
    const replay = await buildCalibrationReplayManifest({
      runDir, rubricVersion: 'v3', judgeModel: null, rubricTemplate: 'x', calibrationSets: null,
    })
    expect(replay).toEqual({ manifestPath: null, dispatchReceiptPath: null, requests: [] })
  })
})
