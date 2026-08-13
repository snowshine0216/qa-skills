// calibrationReplay.mjs — three-trial calibration replay manifest planning + the
// calibration-set loaders (extracted from goldenOracle.mjs, Task 4, design §5.2
// "Three-trial calibration and bundle version 3"). Filesystem reads/writes are
// explicit I/O functions; the trial/request planning inside buildCalibrationReplayManifest
// is otherwise pure over its already-loaded inputs.
//
// Task 5 (design §5.2, §7): scoreThreeTrialCalibration aggregates the six trial
// result files into per-trial agreement + a per-trial canonical contract (receipt
// identity + byte digests), then binds the result to the main recall's dispatch
// identity. Contract building (buildCalibrationTrialContract/contractDigest) is
// exposed as a pure pair so drift in any one contract field (requested/resolved
// model, provider route, inference settings, prompt, rubric, or label/snapshot
// content) is independently testable without a live three-trial run.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fillRubric, judgeAgreement, assertLeafHasEvidence } from './goldenOracle.mjs'
import { canonicalJson, sha256Hex, validateDispatchReceipt, identityDigest } from './judgeDispatchReceipt.mjs'
import { buildDispatchRequest, dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const GOLDENS_DIR = resolve(__dirname, '..', 'goldens')
const goldenCalibrationPath = (featureId) => join(GOLDENS_DIR, `${featureId}.calibration.json`)
const RULE3_CALIBRATION_PATH = join(GOLDENS_DIR, 'rubric-rule3.calibration.json')
const goldenSnapshotPath = (name) => join(GOLDENS_DIR, name)

// Design §5.2: each calibration run dispatches THREE identical trials per set
// (feature, rule3), trial-major/set-minor ordered.
const TRIAL_NUMBERS = [1, 2, 3]

// Design §5.2/§9: the versioned aggregate-trust policy and its 0.90 threshold.
export const THREE_TRIAL_POLICY_VERSION = 'three-trial-all-pass-v1'
export const TRIAL_AGREEMENT_THRESHOLD = 0.9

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
      ...buildDispatchRequest({ agentName: 'general-purpose', args: { task, output_file: outputFile } }),
    }
  }))

  const dispatchReceiptPath = join(evalDir, 'golden_oracle_calibration_dispatch_receipt.json')
  const manifest = {
    schema_version: 2,
    judge_model_id: judgeModel,
    rubric_version: rubricVersion,
    dispatch_receipt_path: dispatchReceiptPath,
    requests: requests.map((r) => ({ request_id: r.request_id, trial: r.trial, set_key: r.set_key, dispatch: r.dispatch })),
  }
  const manifestPath = join(evalDir, 'golden_oracle_calibration_replay_manifest.json')
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8')

  return {
    manifestPath,
    dispatchReceiptPath,
    requests: requests.map(({ request_id, trial, set_key, key, leaves, outputFile }) => ({ request_id, trial, set_key, key, leaves, outputFile })),
  }
}

// ── Task 5: three-trial scoring + per-trial canonical contract (design §5.2, §7) ──

// I/O, non-throwing: reads a small JSON sidecar (a dispatch receipt), returning
// null on any read/parse failure. Distinct from readTrialResultOrAbsent below —
// a missing/invalid RECEIPT never hard-fails (§7: "make the contract invalid and
// the judge untrusted"); only a missing/invalid RESULT file does.
async function readJsonOrNull(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return null
  }
}

// Pure: a `covered`/`missed` result entry must name a known, non-duplicate leaf
// from THIS request's own expected leaf set, and (via assertLeafHasEvidence,
// reused verbatim from goldenOracle.mjs) a `covered` verdict must carry evidence.
// An expected leaf the judge never mentions is NOT an error here — it is scored
// as a disagreement by judgeAgreement's Map.get-miss semantics (§7: "an omitted
// expected leaf is a disagreement, not pending").
function validateTrialVerdicts(perLeaf, expectedLeaves, outputFile) {
  const expected = new Set(expectedLeaves)
  const seen = new Set()
  perLeaf.forEach((entry) => {
    if (!entry || typeof entry.leaf !== 'string') {
      throw new Error(`GOLDEN_ORACLE_CALIBRATION_INVALID_VERDICT: ${outputFile} has a malformed per_leaf entry`)
    }
    if (entry.verdict !== 'covered' && entry.verdict !== 'missed') {
      throw new Error(`GOLDEN_ORACLE_CALIBRATION_INVALID_VERDICT: ${outputFile} leaf "${entry.leaf}" has an invalid verdict "${entry.verdict}"`)
    }
    if (seen.has(entry.leaf)) {
      throw new Error(`GOLDEN_ORACLE_CALIBRATION_DUPLICATE_LEAF: ${outputFile} duplicate leaf "${entry.leaf}"`)
    }
    seen.add(entry.leaf)
    if (!expected.has(entry.leaf)) {
      throw new Error(`GOLDEN_ORACLE_CALIBRATION_UNKNOWN_LEAF: ${outputFile} unknown leaf "${entry.leaf}" is not in the expected calibration set`)
    }
    assertLeafHasEvidence(entry)
  })
}

// I/O: reads one trial-request's result file. Absence (ENOENT) is "pending", not
// an error. A file that EXISTS but is unreadable/invalid JSON, the wrong shape,
// or fails validateTrialVerdicts hard-fails immediately (§7) — independent of
// whether the other five requests are still absent, so a malformed/evidence-less
// result is never silently swallowed by an overall-pending set.
async function readTrialResultOrAbsent(request) {
  let raw
  try {
    raw = await readFile(request.outputFile, 'utf8')
  } catch (err) {
    if (err && err.code === 'ENOENT') return { status: 'absent' }
    throw err
  }
  let json
  try {
    json = JSON.parse(raw)
  } catch {
    throw new Error(`GOLDEN_ORACLE_CALIBRATION_MALFORMED_RESULT: ${request.outputFile} is not valid JSON`)
  }
  if (!json || typeof json !== 'object' || !Array.isArray(json.per_leaf)) {
    throw new Error(`GOLDEN_ORACLE_CALIBRATION_MALFORMED_RESULT: ${request.outputFile} is missing a per_leaf array`)
  }
  validateTrialVerdicts(json.per_leaf, request.leaves, request.outputFile)
  return { status: 'present', json }
}

// I/O: reads every trial-request's result. Returns null (pending) when ANY of
// them is absent — a six-absent set and a partial set are both "pending" under
// this same gate (§7); a malformed/invalid PRESENT file still throws regardless.
async function readAllTrialResults(requests) {
  const entries = await Promise.all(requests.map(async (r) => [r.request_id, { ...r, ...(await readTrialResultOrAbsent(r)) }]))
  if (entries.some(([, v]) => v.status === 'absent')) return null
  return new Map(entries)
}

// I/O: per-set byte digests that are constant across all three trials — the
// calibration JSON (hand labels, minus the injected `key` field), the pinned
// plan snapshot, and the exact rendered prompt dispatched (read back from the
// written manifest, so the digest matches what the judge actually saw).
async function buildSetDigests(calibrationSets, manifestJson) {
  const entries = await Promise.all(calibrationSets.map(async (set) => {
    const snapshotText = await loadPlanSnapshot(set.plan_snapshot)
    const { key, ...calibrationJson } = set
    const manifestRequest = manifestJson.requests.find((r) => r.set_key === set.key)
    return [set.key, {
      calibration_sha256: sha256Hex(canonicalJson(calibrationJson)),
      snapshot_sha256: sha256Hex(snapshotText),
      prompt_sha256: sha256Hex(dispatchOf(manifestRequest).args.task),
    }]
  }))
  return new Map(entries)
}

// Pure: the receipt-attested execution identity fields for one request id, or an
// explicit null triple when the receipt has no row for it (§7: "represent
// missing identity fields as null in the canonical contract").
function identityFieldsForRequest(rowsById, requestId) {
  const row = rowsById[requestId]
  if (!row) return { provider_route: null, resolved_model_id: null, inference_settings: null }
  return {
    provider_route: row.provider_route ?? null,
    resolved_model_id: row.resolved_model_id ?? null,
    inference_settings: row.inference_settings ?? null,
  }
}

// Pure: one trial's canonical contract (design §5.2) — policy version + 0.90
// threshold, rubric version + raw-file digest, and its requests SORTED BY SET KEY
// (feature, then rule3), each carrying the requested judge_model_id (from the
// manifest) plus the resolved model id / provider route / inference settings
// (from the dispatch receipt) and the calibration/snapshot/prompt byte digests.
// Trial number, output paths, and result content are deliberately excluded.
export function buildCalibrationTrialContract({ rubricVersion, rubricSha256, requests }) {
  const sortedRequests = [...requests]
    .sort((a, b) => (a.set_key < b.set_key ? -1 : a.set_key > b.set_key ? 1 : 0))
    .map(({ set_key, judge_model_id, provider_route, resolved_model_id, inference_settings, calibration_sha256, snapshot_sha256, prompt_sha256 }) => ({
      set_key, judge_model_id, provider_route, resolved_model_id, inference_settings, calibration_sha256, snapshot_sha256, prompt_sha256,
    }))
  return {
    policy_version: THREE_TRIAL_POLICY_VERSION,
    threshold: TRIAL_AGREEMENT_THRESHOLD,
    rubric_version: rubricVersion,
    rubric_sha256: rubricSha256,
    requests: sortedRequests,
  }
}

// Pure: canonical-JSON SHA-256 digest of a trial contract (or any canonicalizable
// value) — UTF-8, recursively sorted keys, preserved array order.
export function contractDigest(contract) {
  return sha256Hex(canonicalJson(contract))
}

// Pure: contract_errors entries for identity DRIFT — a request whose receipt-row
// execution identity differs from its set's trial-1 reference, even though both
// rows are individually well-formed (so validateDispatchReceipt's per-row checks
// pass but the CROSS-TRIAL contract still must not be treated as common/valid).
function driftErrors(rowsById, setKeys) {
  return setKeys.flatMap((setKey) => {
    const refId = `trial-${TRIAL_NUMBERS[0]}-${setKey}`
    const refRow = rowsById[refId]
    if (!refRow) return []
    const refDigest = identityDigest(refRow)
    return TRIAL_NUMBERS.slice(1).flatMap((trial) => {
      const id = `trial-${trial}-${setKey}`
      const row = rowsById[id]
      if (!row) return []
      return identityDigest(row) === refDigest ? [] : [`identity drift: ${id} does not match ${refId}`]
    })
  })
}

// I/O: binds the calibration replay's execution identity to the main recall's
// dispatch identity (design §5.2: "All six calibration requests must share one
// identity, and the main recall identity must equal it"). recall_execution_sha256
// is the main recall receipt row's identity digest (or null if that row is
// absent); recall_execution_matches additionally requires the recall receipt to
// validate AND all six calibration rows to already share one identity.
export async function bindRecallExecution({ calibrationRowsById, sixRequestIds, recallManifestPath, recallDispatchReceiptPath }) {
  const calibrationDigests = sixRequestIds.map((id) => {
    const row = calibrationRowsById[id]
    return row ? identityDigest(row) : null
  })
  const calibrationIdentityDigest = calibrationDigests.every((d) => d !== null) && new Set(calibrationDigests).size === 1
    ? calibrationDigests[0]
    : null

  const recallManifestBytes = await readFile(recallManifestPath)
  const recallReceiptJson = await readJsonOrNull(recallDispatchReceiptPath)
  const recallValidation = validateDispatchReceipt(recallReceiptJson, { manifestBytes: recallManifestBytes, expectedRequestIds: ['recall-main'] })
  const recallRow = recallValidation.rowsById['recall-main'] || null
  const recall_execution_sha256 = recallRow ? identityDigest(recallRow) : null
  const recall_execution_matches = Boolean(
    recallValidation.valid
    && calibrationIdentityDigest !== null
    && recall_execution_sha256 !== null
    && recall_execution_sha256 === calibrationIdentityDigest,
  )
  return { recall_execution_sha256, recall_execution_matches }
}

// I/O: composes the full Task 5 scoring pass — reads the six trial results (pure
// validation per file), the calibration dispatch receipt, and (once the main
// recall result exists) the recall dispatch receipt, into bundle v3's
// `calibration` object (design §5.2). Returns `{ calibration: null, untrusted:
// null }` while any of the six trial results is absent (§7) or when the feature
// has no calibration set at all (pre-v3 opt-in behavior preserved).
//
// `calibration.agreement` is the MINIMUM of the three trials' union agreements;
// `replay_trusted` requires a valid receipt contract with all three trial digests
// EQUAL (a common contract) as well as every trial reaching the 0.90 threshold —
// receipt-row drift between trials (a different resolved model/route/settings
// per trial) still individually validates each row but breaks digest equality,
// so it always makes `contract_valid` (and therefore `replay_trusted`) false,
// even when every trial's raw agreement clears 0.90 (§7).
//
// Before the main recall RESULT exists, `recall_execution_sha256`,
// `recall_execution_matches`, `calibration.trusted`, and the top-level
// `untrusted` all stay null while trial agreement remains visible. Once it
// exists, a missing/invalid recall receipt or an identity mismatch forces
// `recall_execution_matches: false` and therefore `trusted: false` /
// `untrusted: true`, without discarding the raw recall.judge/recall.combined
// numbers computed elsewhere — they are simply explicitly untrusted.
export async function scoreThreeTrialCalibration({
  calibrationSets, replay, rubricTemplate, rubricVersion,
  recallResultExists, recallManifestPath, recallDispatchReceiptPath,
}) {
  if (!calibrationSets || calibrationSets.length === 0 || !replay || !replay.requests || replay.requests.length === 0) {
    return { calibration: null, untrusted: null }
  }

  const resultsById = await readAllTrialResults(replay.requests)
  if (resultsById === null) return { calibration: null, untrusted: null }

  const setKeys = calibrationSets.map((s) => s.key)
  const unionLabels = calibrationSets.flatMap((s) => s.labels)

  const manifestBytes = await readFile(replay.manifestPath)
  const manifestJson = JSON.parse(manifestBytes.toString('utf8'))
  const judgeModelId = manifestJson.judge_model_id
  const rubricSha256 = sha256Hex(rubricTemplate)
  const setDigests = await buildSetDigests(calibrationSets, manifestJson)

  const receiptJson = await readJsonOrNull(replay.dispatchReceiptPath)
  const sixRequestIds = replay.requests.map((r) => r.request_id)
  const receiptValidation = validateDispatchReceipt(receiptJson, { manifestBytes, expectedRequestIds: sixRequestIds })

  const trials = TRIAL_NUMBERS.map((trial) => {
    const verdicts = setKeys.flatMap((setKey) => resultsById.get(`trial-${trial}-${setKey}`).json.per_leaf)
    const { agreement } = judgeAgreement(verdicts, unionLabels)
    const contract = buildCalibrationTrialContract({
      rubricVersion,
      rubricSha256,
      requests: setKeys.map((setKey) => ({
        set_key: setKey,
        judge_model_id: judgeModelId,
        ...identityFieldsForRequest(receiptValidation.rowsById, `trial-${trial}-${setKey}`),
        ...setDigests.get(setKey),
      })),
    })
    return { trial, agreement, contract_sha256: contractDigest(contract) }
  })

  const digestValues = new Set(trials.map((t) => t.contract_sha256))
  const digestsMatch = digestValues.size === 1
  const commonDigest = digestsMatch ? trials[0].contract_sha256 : null
  const contract_valid = receiptValidation.valid && digestsMatch
  const contract_errors = [...receiptValidation.errors, ...driftErrors(receiptValidation.rowsById, setKeys)]
  const agreement = Math.min(...trials.map((t) => t.agreement))
  const replay_trusted = contract_valid && trials.every((t) => t.agreement >= TRIAL_AGREEMENT_THRESHOLD)

  const base = {
    agreement,
    threshold: TRIAL_AGREEMENT_THRESHOLD,
    policy_version: THREE_TRIAL_POLICY_VERSION,
    replay_trusted,
    contract_sha256: commonDigest,
    contract_valid,
    contract_errors,
    trials,
  }

  if (!recallResultExists) {
    return {
      calibration: { ...base, recall_execution_sha256: null, recall_execution_matches: null, trusted: null },
      untrusted: null,
    }
  }

  const { recall_execution_sha256, recall_execution_matches } = await bindRecallExecution({
    calibrationRowsById: receiptValidation.rowsById, sixRequestIds, recallManifestPath, recallDispatchReceiptPath,
  })
  const trusted = replay_trusted && recall_execution_matches
  return {
    calibration: { ...base, recall_execution_sha256, recall_execution_matches, trusted },
    untrusted: !trusted,
  }
}
