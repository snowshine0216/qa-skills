// calibrationReplay.mjs — three-trial calibration replay manifest planning + the
// calibration-set loaders (extracted from goldenOracle.mjs, Task 4, design §5.2
// "Three-trial calibration and bundle version 3"). Filesystem reads/writes are
// explicit I/O functions; the trial/request planning inside buildCalibrationReplayManifest
// is otherwise pure over its already-loaded inputs.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fillRubric } from './goldenOracle.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const GOLDENS_DIR = resolve(__dirname, '..', 'goldens')
const goldenCalibrationPath = (featureId) => join(GOLDENS_DIR, `${featureId}.calibration.json`)
const RULE3_CALIBRATION_PATH = join(GOLDENS_DIR, 'rubric-rule3.calibration.json')
const goldenSnapshotPath = (name) => join(GOLDENS_DIR, name)

// Design §5.2: each calibration run dispatches THREE identical trials per set
// (feature, rule3), trial-major/set-minor ordered.
const TRIAL_NUMBERS = [1, 2, 3]

// I/O: the hand-labeled calibration set for featureId, or null if none is staged.
async function loadCalibrationSet(featureId) {
  try {
    return JSON.parse(await readFile(goldenCalibrationPath(featureId), 'utf8'))
  } catch {
    return null
  }
}

// I/O: read a committed plan-snapshot fixture (the frozen plan the human
// calibration labels were made against) by its basename under goldens/.
async function loadPlanSnapshot(snapshotName) {
  return readFile(goldenSnapshotPath(snapshotName), 'utf8')
}

// I/O: the rubric-level rule-3 certification calibration set — feature-agnostic,
// certifies the declaration-credit rule independent of any featureId (ADR 0017),
// or null if the fixture is absent.
async function loadRule3CalibrationSet() {
  try {
    return JSON.parse(await readFile(RULE3_CALIBRATION_PATH, 'utf8'))
  } catch {
    return null
  }
}

// I/O: compose the replay calibration sets — the feature's own set (loaded by
// featureId) plus the rubric-level rule-3 set. Returns null when the feature has
// no calibration set, preserving the pre-v3 "no calibration set -> calibration
// null" behavior (calibration stays a feature opt-in). Exported for tests and
// re-exported from goldenOracle.mjs for back-compat.
export async function loadCalibrationReplaySets(featureId) {
  const featureSet = await loadCalibrationSet(featureId)
  if (!featureSet) return null
  const rule3Set = await loadRule3CalibrationSet()
  return [
    { key: 'feature', ...featureSet },
    ...(rule3Set ? [{ key: 'rule3', ...rule3Set }] : []),
  ]
}

// I/O: builds the calibration-replay manifest — a SEPARATE judge invocation,
// distinct from buildRecallManifest, dispatching THREE IDENTICAL TRIALS per
// pinned snapshot (six requests when both feature + rule3 sets exist; three when
// only the feature set does). Each set's prompt is rendered exactly ONCE and
// reused verbatim across its three trials — trial number and output path never
// alter the rendered `task` string, so Task 5's per-trial contract digest can
// require byte-identical prompts across trials for the same set. Neither request
// carries the current plan or the 96 real golden leaves (ADR 0017, design §3).
// Requests are trial-major, set-minor ordered: trial-1-feature, trial-1-rule3,
// trial-2-feature, trial-2-rule3, trial-3-feature, trial-3-rule3. Result paths are
// unique per (trial, set): golden_oracle_calibration_replay_trial-<N>_<set_key>_result.json.
// Returns the manifest path, the dispatcher-owned receipt sidecar path, and per-request
// {request_id, trial, set_key, key, leaves, outputFile} (key=set_key kept for back-compat)
// so Task 5's scorer can find every result and validate the shared prompt contract.
export async function buildCalibrationReplayManifest({ runDir, rubricVersion, judgeModel, rubricTemplate, calibrationSets }) {
  if (!calibrationSets || calibrationSets.length === 0) {
    return { manifestPath: null, dispatchReceiptPath: null, requests: [] }
  }
  const evalDir = join(runDir, 'eval')
  await mkdir(evalDir, { recursive: true }).catch(() => {})

  // Render each set's prompt ONCE — every trial for that set reuses this exact
  // string (design §5.2: "Every trial for the same set renders the SAME prompt
  // contract").
  const setTasks = await Promise.all(calibrationSets.map(async (set) => ({
    set,
    task: fillRubric(rubricTemplate, {
      goldenLeaves: set.labels.map((l) => l.leaf),
      planMarkdown: await loadPlanSnapshot(set.plan_snapshot),
      dupCandidates: [],
    }),
  })))

  const requests = TRIAL_NUMBERS.flatMap((trial) => setTasks.map(({ set, task }) => {
    const requestId = `trial-${trial}-${set.key}`
    const outputFile = join(evalDir, `golden_oracle_calibration_replay_trial-${trial}_${set.key}_result.json`)
    return {
      request_id: requestId,
      trial,
      set_key: set.key,
      key: set.key,
      leaves: set.labels.map((l) => l.leaf),
      outputFile,
      openclaw: { agentName: 'general-purpose', args: { task, output_file: outputFile } },
    }
  }))

  const dispatchReceiptPath = join(evalDir, 'golden_oracle_calibration_dispatch_receipt.json')
  const manifest = {
    schema_version: 2,
    judge_model_id: judgeModel,
    rubric_version: rubricVersion,
    dispatch_receipt_path: dispatchReceiptPath,
    requests: requests.map((r) => ({ request_id: r.request_id, trial: r.trial, set_key: r.set_key, openclaw: r.openclaw })),
  }
  const manifestPath = join(evalDir, 'golden_oracle_calibration_replay_manifest.json')
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8')

  return {
    manifestPath,
    dispatchReceiptPath,
    requests: requests.map(({ request_id, trial, set_key, key, leaves, outputFile }) => ({ request_id, trial, set_key, key, leaves, outputFile })),
  }
}
