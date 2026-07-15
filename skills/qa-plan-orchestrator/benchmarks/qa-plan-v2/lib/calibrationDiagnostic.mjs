// calibrationDiagnostic.mjs — pure classification core for the READ-ONLY
// calibration diagnostic sidecar (Task 6, design §5.3 "Calibration diagnostic
// and fix boundary"). No filesystem access in this module: the caller
// (goldenOracle.mjs, the I/O edge) reads each trial's result file and passes
// parsed verdicts — or an explicit absent/malformed marker — in; this module
// only classifies. It never computes or returns a trust/agreement verdict —
// that stays scoreThreeTrialCalibration's (calibrationReplay.mjs) job, so a
// diagnostic can never feed back into calibration.trusted/replay_trusted.
//
// Aggregate classification precedence (highest wins; design §5.3):
//   1. malformed result file       5. model variance
//   2. omitted verdict             6. stable semantic disagreement
//   3. malformed verdict           7. agreement
//   4. missing covered evidence
//
// "Partial-trial diagnostics may be written to the sidecar but never produce
// an aggregate" (§5.2/§7): whenever any of the expected (trial, set) result
// files is ABSENT (not yet dispatched), aggregate_counts and every leaf's
// aggregate_class are null — a malformed-but-PRESENT file is not "absent" and
// does not by itself suppress the aggregate; it is classified per-leaf instead.
import { THREE_TRIAL_POLICY_VERSION } from './calibrationReplay.mjs'

export const CALIBRATION_DIAGNOSTIC_SCHEMA_VERSION = 1

const FILE_LEVEL_CLASS = 'malformed_result_file'
// Declared in precedence order 2-4; the file-level class (precedence 1) is
// checked ahead of this list by aggregateClassForLeaf below.
const LEAF_LEVEL_CLASSES = ['omitted_verdict', 'malformed_verdict', 'missing_covered_evidence']

// aggregate_class -> aggregate_counts bucket. The design's aggregate_counts
// schema (§5.3) has exactly six keys — no dedicated "malformed_result_file"
// bucket — so a file-level malformation (a verdict the judge could never have
// produced) is tallied alongside per-leaf malformed_verdict. The leaf-level
// `aggregate_class` field still reports the two cases distinctly.
const COUNT_BUCKET = {
  [FILE_LEVEL_CLASS]: 'malformed_verdict',
  omitted_verdict: 'omitted_verdict',
  malformed_verdict: 'malformed_verdict',
  missing_covered_evidence: 'missing_covered_evidence',
  model_variance: 'model_variance',
  stable_semantic_disagreement: 'stable_semantic_disagreement',
  agreement: 'agreement',
}

// Pure: this trial's file entry for `setKey`, or a synthetic 'absent' one.
function fileForSet(files, setKey) {
  return (files || []).find((f) => f.setKey === setKey) || { setKey, resultFile: null, status: 'absent' }
}

// Pure: one leaf's row for one trial — the LOCAL class (if any) that feeds the
// precedence chain, plus the raw verdict/evidence for visibility. class=null
// means this row is clean: a covered|missed verdict with evidence-if-covered.
function perTrialRow(trial, file, leaf) {
  const base = { trial, result_file: file.resultFile ?? null }
  if (file.status === 'absent') return { ...base, verdict: null, evidence: null, class: null }
  if (file.status === 'malformed') return { ...base, verdict: null, evidence: null, class: FILE_LEVEL_CLASS }

  const entry = (file.perLeaf || []).find((e) => e && e.leaf === leaf)
  if (!entry) return { ...base, verdict: null, evidence: null, class: 'omitted_verdict' }
  if (entry.verdict !== 'covered' && entry.verdict !== 'missed') {
    return { ...base, verdict: entry.verdict ?? null, evidence: entry.evidence ?? null, class: 'malformed_verdict' }
  }
  if (entry.verdict === 'covered' && !String(entry.evidence || '').trim()) {
    return { ...base, verdict: entry.verdict, evidence: entry.evidence ?? null, class: 'missing_covered_evidence' }
  }
  return { ...base, verdict: entry.verdict, evidence: entry.evidence ?? null, class: null }
}

// Pure: the highest-precedence class present across a leaf's per-trial rows;
// when every row is clean (class=null), fall through to variance/agreement.
function aggregateClassForLeaf(perTrial, label) {
  const found = [FILE_LEVEL_CLASS, ...LEAF_LEVEL_CLASSES].find((cls) => perTrial.some((row) => row.class === cls))
  if (found) return found

  const verdicts = perTrial.map((row) => row.verdict)
  if (!verdicts.every((v) => v === verdicts[0])) return 'model_variance'
  return verdicts[0] === label ? 'agreement' : 'stable_semantic_disagreement'
}

// Pure: an expected (trial, set) file that is ABSENT anywhere makes the whole
// diagnostic partial — no aggregate is emitted (§7).
function isPartial(trials) {
  return (trials || []).some((t) => (t.files || []).some((f) => f.status === 'absent'))
}

function emptyAggregateCounts() {
  return {
    agreement: 0, model_variance: 0, stable_semantic_disagreement: 0,
    omitted_verdict: 0, malformed_verdict: 0, missing_covered_evidence: 0,
  }
}

// Pure: one trials[] row — this trial's contract digest (as already computed
// by the caller from the same dispatch-receipt validation the score bundle
// used), its result-file paths, a covered/missed/omitted/malformed tally over
// every expected leaf that has a non-absent file for this trial, and readable
// trial_errors. The four counts do NOT always sum to expectedLeaves.length: a
// leaf whose (trial, set) file is `absent` (not yet dispatched) contributes to
// none of the four buckets and is silently uncounted here — see `isPartial`,
// which is what actually forces the diagnostic to withhold an aggregate for a
// partial trial, not a reconciled per-trial sum.
function trialSummaryRow(trialRow, expectedLeaves) {
  const counts = { covered: 0, missed: 0, omitted: 0, malformed: 0 }
  const trial_errors = (trialRow.files || [])
    .filter((f) => f.status === 'malformed')
    .map((f) => `${f.setKey} result file is malformed: ${f.error || 'unreadable/invalid shape'}`)

  expectedLeaves.forEach((leaf) => {
    const row = perTrialRow(trialRow.trial, fileForSet(trialRow.files, leaf.setKey), leaf.leaf)
    if (row.class === FILE_LEVEL_CLASS) {
      counts.malformed += 1
    } else if (row.class === 'omitted_verdict') {
      counts.omitted += 1
      trial_errors.push(`omitted verdict for "${leaf.leaf}"`)
    } else if (row.class === 'malformed_verdict') {
      counts.malformed += 1
      trial_errors.push(`malformed verdict for "${leaf.leaf}": ${JSON.stringify(row.verdict)}`)
    } else if (row.verdict === 'covered') {
      counts.covered += 1
      if (row.class === 'missing_covered_evidence') trial_errors.push(`missing evidence for covered leaf "${leaf.leaf}"`)
    } else if (row.verdict === 'missed') {
      counts.missed += 1
    }
  })

  return {
    trial: trialRow.trial,
    contract_sha256: trialRow.contractSha256 ?? null,
    result_files: (trialRow.files || []).map((f) => f.resultFile).filter((p) => p != null),
    verdict_counts: counts,
    trial_errors,
  }
}

/**
 * Pure classification transform (design §5.3). Never touches the filesystem
 * and never computes/returns a trust field — a diagnostic cannot change trust
 * policy by construction (its output shape has no `trusted`/`replay_trusted`
 * key at all).
 *
 * @param {object[]} trials  One row per trial number, each
 *   `{ trial, contractSha256, files: [{ setKey, resultFile, status: 'present'|'absent'|'malformed', perLeaf?, error? }] }`.
 * @param {object[]} expectedLeaves  The frozen calibration union, each
 *   `{ leaf, setKey, label }` (label is the hand-labeled 'covered'|'missed').
 * @param {string|null} [aggregateContractSha256]  The common trial-contract
 *   digest the caller already validated, or null. Forced null whenever the
 *   trial set is partial.
 * @returns {object} the exact `eval/golden_oracle_calibration_diagnostic.json` shape.
 */
export function buildCalibrationDiagnostic({ trials, expectedLeaves, aggregateContractSha256 = null }) {
  const safeTrials = [...(trials || [])].sort((a, b) => a.trial - b.trial)
  const safeLeaves = expectedLeaves || []
  const partial = isPartial(safeTrials)

  const leaves = safeLeaves.map(({ leaf, setKey, label }) => {
    const perTrial = safeTrials.map((t) => perTrialRow(t.trial, fileForSet(t.files, setKey), leaf))
    return { leaf, label, per_trial: perTrial, aggregate_class: partial ? null : aggregateClassForLeaf(perTrial, label) }
  })

  const aggregate_counts = partial ? null : leaves.reduce((counts, l) => (
    { ...counts, [COUNT_BUCKET[l.aggregate_class]]: counts[COUNT_BUCKET[l.aggregate_class]] + 1 }
  ), emptyAggregateCounts())

  return {
    schema_version: CALIBRATION_DIAGNOSTIC_SCHEMA_VERSION,
    policy_version: THREE_TRIAL_POLICY_VERSION,
    contract_sha256: partial ? null : (aggregateContractSha256 ?? null),
    trials: safeTrials.map((t) => trialSummaryRow(t, safeLeaves)),
    leaves,
    aggregate_counts,
  }
}
