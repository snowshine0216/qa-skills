// calibrationDiagnostic.test.mjs — Task 6 (design §5.3 "Calibration diagnostic
// and fix boundary"). buildCalibrationDiagnostic is pure (no filesystem access):
// every fixture here hand-constructs the `trials`/`expectedLeaves` shape the I/O
// edge (goldenOracle.mjs) would otherwise assemble from real result files.
import { describe, it, expect } from 'vitest'
import { buildCalibrationDiagnostic, CALIBRATION_DIAGNOSTIC_SCHEMA_VERSION } from '../lib/calibrationDiagnostic.mjs'
import { THREE_TRIAL_POLICY_VERSION } from '../lib/calibrationReplay.mjs'

// One small two-leaf calibration union (one leaf per set) — enough to exercise
// every precedence branch without the noise of the real 19+5 BCIN-8337 fixture.
const EXPECTED_LEAVES = [
  { leaf: 'Feature Branch > leaf A', setKey: 'feature', label: 'covered' },
  { leaf: 'Rule3 Branch > leaf B', setKey: 'rule3', label: 'missed' },
]

const FILES = {
  feature: 'eval/golden_oracle_calibration_replay_trial-N_feature_result.json',
  rule3: 'eval/golden_oracle_calibration_replay_trial-N_rule3_result.json',
}

// A "clean" trial: both set files present, correctly reproducing every label
// with evidence supplied for covered verdicts.
function cleanTrial(trial, overrides = {}) {
  const feature = overrides.feature ?? {
    status: 'present',
    perLeaf: [{ leaf: 'Feature Branch > leaf A', verdict: 'covered', evidence: 'quote' }],
  }
  const rule3 = overrides.rule3 ?? {
    status: 'present',
    perLeaf: [{ leaf: 'Rule3 Branch > leaf B', verdict: 'missed', evidence: '' }],
  }
  return {
    trial,
    contractSha256: 'contractSha256' in overrides ? overrides.contractSha256 : `contract-sha-trial-${trial}`,
    files: [
      { setKey: 'feature', resultFile: FILES.feature.replace('N', trial), ...feature },
      { setKey: 'rule3', resultFile: FILES.rule3.replace('N', trial), ...rule3 },
    ],
  }
}

function threeCleanTrials() {
  return [cleanTrial(1), cleanTrial(2), cleanTrial(3)]
}

describe('buildCalibrationDiagnostic — exact schema', () => {
  it('emits exactly the design §5.3 top-level shape', () => {
    const out = buildCalibrationDiagnostic({
      trials: threeCleanTrials(), expectedLeaves: EXPECTED_LEAVES, aggregateContractSha256: 'common-digest',
    })
    expect(Object.keys(out).sort()).toEqual([
      'aggregate_counts', 'contract_sha256', 'leaves', 'policy_version', 'schema_version', 'trials',
    ])
    expect(out.schema_version).toBe(1)
    expect(out.schema_version).toBe(CALIBRATION_DIAGNOSTIC_SCHEMA_VERSION)
    expect(out.policy_version).toBe(THREE_TRIAL_POLICY_VERSION)
    expect(out.policy_version).toBe('three-trial-all-pass-v1')
  })

  it('every trials[] row has the exact { trial, contract_sha256, result_files, verdict_counts, trial_errors } shape', () => {
    const out = buildCalibrationDiagnostic({ trials: threeCleanTrials(), expectedLeaves: EXPECTED_LEAVES })
    expect(out.trials).toHaveLength(3)
    out.trials.forEach((row, i) => {
      expect(Object.keys(row).sort()).toEqual(['contract_sha256', 'result_files', 'trial', 'trial_errors', 'verdict_counts'])
      expect(row.trial).toBe(i + 1)
      expect(Object.keys(row.verdict_counts).sort()).toEqual(['covered', 'malformed', 'missed', 'omitted'])
    })
  })

  it('every leaves[] row has the exact { leaf, label, per_trial, aggregate_class } shape, one row per trial in per_trial', () => {
    const out = buildCalibrationDiagnostic({ trials: threeCleanTrials(), expectedLeaves: EXPECTED_LEAVES, aggregateContractSha256: 'x' })
    expect(out.leaves).toHaveLength(EXPECTED_LEAVES.length)
    out.leaves.forEach((row) => {
      expect(Object.keys(row).sort()).toEqual(['aggregate_class', 'label', 'leaf', 'per_trial'])
      expect(row.per_trial).toHaveLength(3)
      row.per_trial.forEach((pt, i) => {
        expect(pt.trial).toBe(i + 1)
        expect(Object.keys(pt).sort()).toEqual(['class', 'evidence', 'result_file', 'trial', 'verdict'])
      })
    })
  })

  it('aggregate_counts has exactly the six design-named buckets', () => {
    const out = buildCalibrationDiagnostic({ trials: threeCleanTrials(), expectedLeaves: EXPECTED_LEAVES, aggregateContractSha256: 'x' })
    expect(Object.keys(out.aggregate_counts).sort()).toEqual([
      'agreement', 'malformed_verdict', 'missing_covered_evidence', 'model_variance', 'omitted_verdict', 'stable_semantic_disagreement',
    ])
  })
})

describe('buildCalibrationDiagnostic — every expected calibration leaf has THREE per-trial rows', () => {
  it('holds even when a trial is entirely absent (still 3 rows, one absent)', () => {
    const trials = [cleanTrial(1), cleanTrial(2, { feature: { status: 'absent' }, rule3: { status: 'absent' } }), cleanTrial(3)]
    const out = buildCalibrationDiagnostic({ trials, expectedLeaves: EXPECTED_LEAVES })
    out.leaves.forEach((l) => expect(l.per_trial).toHaveLength(3))
    expect(out.leaves.find((l) => l.leaf === 'Feature Branch > leaf A').per_trial[1]).toMatchObject({ trial: 2, verdict: null, class: null })
  })
})

describe('buildCalibrationDiagnostic — counts reconcile to the expected-leaf count', () => {
  it('the four verdict_counts buckets sum to expectedLeaves.length for every trial', () => {
    const out = buildCalibrationDiagnostic({ trials: threeCleanTrials(), expectedLeaves: EXPECTED_LEAVES })
    out.trials.forEach((row) => {
      const sum = row.verdict_counts.covered + row.verdict_counts.missed + row.verdict_counts.omitted + row.verdict_counts.malformed
      expect(sum).toBe(EXPECTED_LEAVES.length)
    })
  })

  it('the six aggregate_counts buckets sum to expectedLeaves.length', () => {
    const out = buildCalibrationDiagnostic({ trials: threeCleanTrials(), expectedLeaves: EXPECTED_LEAVES, aggregateContractSha256: 'x' })
    const sum = Object.values(out.aggregate_counts).reduce((a, b) => a + b, 0)
    expect(sum).toBe(EXPECTED_LEAVES.length)
  })
})

describe('buildCalibrationDiagnostic — trial result paths + digests recorded', () => {
  it('records each trial contract_sha256 and its result_files verbatim', () => {
    const out = buildCalibrationDiagnostic({ trials: threeCleanTrials(), expectedLeaves: EXPECTED_LEAVES })
    expect(out.trials.map((t) => t.contract_sha256)).toEqual(['contract-sha-trial-1', 'contract-sha-trial-2', 'contract-sha-trial-3'])
    expect(out.trials[0].result_files).toEqual([
      'eval/golden_oracle_calibration_replay_trial-1_feature_result.json',
      'eval/golden_oracle_calibration_replay_trial-1_rule3_result.json',
    ])
  })

  it('a null per-trial contractSha256 input surfaces as null, never coerced', () => {
    const trials = [cleanTrial(1, { contractSha256: null }), cleanTrial(2), cleanTrial(3)]
    const out = buildCalibrationDiagnostic({ trials, expectedLeaves: EXPECTED_LEAVES })
    expect(out.trials[0].contract_sha256).toBeNull()
  })
})

describe('buildCalibrationDiagnostic — partial trial set never claims an aggregate', () => {
  it('one absent (trial, set) file forces aggregate_counts null and every leaf aggregate_class null, even for an unaffected leaf', () => {
    const trials = [cleanTrial(1), cleanTrial(2, { rule3: { status: 'absent' } }), cleanTrial(3)]
    const out = buildCalibrationDiagnostic({ trials, expectedLeaves: EXPECTED_LEAVES, aggregateContractSha256: 'common-digest' })

    expect(out.aggregate_counts).toBeNull()
    expect(out.contract_sha256).toBeNull() // top-level aggregate digest also suppressed
    out.leaves.forEach((l) => expect(l.aggregate_class).toBeNull())
    // per-trial rows for the STILL-PRESENT feature leaf are unaffected — only the aggregate is suppressed.
    const featureLeaf = out.leaves.find((l) => l.leaf === 'Feature Branch > leaf A')
    expect(featureLeaf.per_trial.every((pt) => pt.verdict === 'covered')).toBe(true)
  })

  it('per-trial rows for what IS present are still written even though no aggregate is emitted', () => {
    const trials = [cleanTrial(1), cleanTrial(2, { feature: { status: 'absent' }, rule3: { status: 'absent' } }), cleanTrial(3)]
    const out = buildCalibrationDiagnostic({ trials, expectedLeaves: EXPECTED_LEAVES })
    expect(out.trials).toHaveLength(3)
    expect(out.trials[0].verdict_counts.covered).toBe(1) // trial 1 (feature) still tallied
    expect(out.trials[1].verdict_counts.omitted + out.trials[1].verdict_counts.missed + out.trials[1].verdict_counts.covered + out.trials[1].verdict_counts.malformed).toBe(0)
  })
})

// One test per precedence level (design §5.3: "1. malformed result file; 2.
// omitted verdict; 3. malformed verdict; 4. missing covered evidence; 5. model
// variance; 6. stable semantic disagreement; 7. agreement" — highest wins).
// Each test layers a LOWER-precedence condition into another trial to prove
// the higher one still wins.
describe('buildCalibrationDiagnostic — aggregate_class precedence (1 -> 7, highest wins)', () => {
  const LEAF = EXPECTED_LEAVES[0] // { leaf: 'Feature Branch > leaf A', setKey: 'feature', label: 'covered' }
  const covered = { leaf: LEAF.leaf, verdict: 'covered', evidence: 'quote' }
  const rule3Ok = { status: 'present', perLeaf: [{ leaf: 'Rule3 Branch > leaf B', verdict: 'missed', evidence: '' }] }

  function leafRow(out) {
    return out.leaves.find((l) => l.leaf === LEAF.leaf)
  }

  it('1. malformed result file beats omitted verdict AND malformed verdict co-occurring on the same leaf', () => {
    const trials = [
      cleanTrial(1, { feature: { status: 'malformed', error: 'not JSON' }, rule3: rule3Ok }), // malformed result file
      cleanTrial(2, { feature: { status: 'present', perLeaf: [] }, rule3: rule3Ok }),          // omitted verdict
      cleanTrial(3, { feature: { status: 'present', perLeaf: [{ leaf: LEAF.leaf, verdict: 'maybe', evidence: 'x' }] }, rule3: rule3Ok }), // malformed verdict
    ]
    const out = buildCalibrationDiagnostic({ trials, expectedLeaves: EXPECTED_LEAVES, aggregateContractSha256: 'x' })
    expect(leafRow(out).aggregate_class).toBe('malformed_result_file')
  })

  it('2. omitted verdict beats malformed verdict AND missing covered evidence (no malformed FILE present anywhere)', () => {
    const trials = [
      cleanTrial(1, { feature: { status: 'present', perLeaf: [] }, rule3: rule3Ok }), // omitted verdict
      cleanTrial(2, { feature: { status: 'present', perLeaf: [{ leaf: LEAF.leaf, verdict: 'maybe', evidence: 'x' }] }, rule3: rule3Ok }), // malformed verdict
      cleanTrial(3, { feature: { status: 'present', perLeaf: [{ leaf: LEAF.leaf, verdict: 'covered', evidence: '' }] }, rule3: rule3Ok }), // missing evidence
    ]
    const out = buildCalibrationDiagnostic({ trials, expectedLeaves: EXPECTED_LEAVES, aggregateContractSha256: 'x' })
    expect(leafRow(out).aggregate_class).toBe('omitted_verdict')
  })

  it('3. malformed verdict beats missing covered evidence AND model variance (no malformed file, no omission anywhere)', () => {
    const trials = [
      cleanTrial(1, { feature: { status: 'present', perLeaf: [{ leaf: LEAF.leaf, verdict: 'maybe', evidence: 'x' }] }, rule3: rule3Ok }), // malformed verdict
      cleanTrial(2, { feature: { status: 'present', perLeaf: [{ leaf: LEAF.leaf, verdict: 'covered', evidence: '' }] }, rule3: rule3Ok }), // missing evidence
      cleanTrial(3, { feature: { status: 'present', perLeaf: [{ leaf: LEAF.leaf, verdict: 'missed', evidence: '' }] }, rule3: rule3Ok }), // clean but different verdict (would be model variance)
    ]
    const out = buildCalibrationDiagnostic({ trials, expectedLeaves: EXPECTED_LEAVES, aggregateContractSha256: 'x' })
    expect(leafRow(out).aggregate_class).toBe('malformed_verdict')
  })

  it('4. missing covered evidence beats model variance AND stable semantic disagreement (no malformed/omitted anywhere)', () => {
    const trials = [
      cleanTrial(1, { feature: { status: 'present', perLeaf: [{ leaf: LEAF.leaf, verdict: 'covered', evidence: '' }] }, rule3: rule3Ok }), // missing evidence
      cleanTrial(2, { feature: { status: 'present', perLeaf: [{ leaf: LEAF.leaf, verdict: 'missed', evidence: '' }] }, rule3: rule3Ok }),  // clean, differs from trial 3 -> would be variance
      cleanTrial(3, { feature: { status: 'present', perLeaf: [{ leaf: LEAF.leaf, verdict: 'missed', evidence: '' }] }, rule3: rule3Ok }),  // clean, disagrees with label 'covered'
    ]
    const out = buildCalibrationDiagnostic({ trials, expectedLeaves: EXPECTED_LEAVES, aggregateContractSha256: 'x' })
    expect(leafRow(out).aggregate_class).toBe('missing_covered_evidence')
  })

  it('5. model variance beats stable semantic disagreement (verdicts differ across trials, none malformed/omitted/evidence-less)', () => {
    const trials = [
      cleanTrial(1, { feature: { status: 'present', perLeaf: [covered] } }),                                              // covered (matches label)
      cleanTrial(2, { feature: { status: 'present', perLeaf: [{ leaf: LEAF.leaf, verdict: 'missed', evidence: '' }] } }), // missed -> differs from trial 1
      cleanTrial(3, { feature: { status: 'present', perLeaf: [{ leaf: LEAF.leaf, verdict: 'missed', evidence: '' }] } }), // missed
    ]
    const out = buildCalibrationDiagnostic({ trials, expectedLeaves: EXPECTED_LEAVES, aggregateContractSha256: 'x' })
    expect(leafRow(out).aggregate_class).toBe('model_variance')
  })

  it('6. stable semantic disagreement: identical verdict across all three trials, disagreeing with the label', () => {
    const missed = { leaf: LEAF.leaf, verdict: 'missed', evidence: '' }
    const trials = [cleanTrial(1, { feature: { status: 'present', perLeaf: [missed] } }), cleanTrial(2, { feature: { status: 'present', perLeaf: [missed] } }), cleanTrial(3, { feature: { status: 'present', perLeaf: [missed] } })]
    const out = buildCalibrationDiagnostic({ trials, expectedLeaves: EXPECTED_LEAVES, aggregateContractSha256: 'x' })
    expect(leafRow(out).aggregate_class).toBe('stable_semantic_disagreement') // label is 'covered'
  })

  it('7. agreement: identical verdict across all three trials, matching the label', () => {
    const out = buildCalibrationDiagnostic({ trials: threeCleanTrials(), expectedLeaves: EXPECTED_LEAVES, aggregateContractSha256: 'x' })
    expect(leafRow(out).aggregate_class).toBe('agreement')
    // and the rule3 leaf (label 'missed', clean 'missed' every trial) agrees too.
    expect(out.leaves.find((l) => l.leaf === 'Rule3 Branch > leaf B').aggregate_class).toBe('agreement')
  })
})

describe('buildCalibrationDiagnostic — output never carries a trust field', () => {
  it('has no trusted/replay_trusted/untrusted key at any level — a diagnostic cannot express trust, only classification', () => {
    const out = buildCalibrationDiagnostic({ trials: threeCleanTrials(), expectedLeaves: EXPECTED_LEAVES, aggregateContractSha256: 'x' })
    expect(out).not.toHaveProperty('trusted')
    expect(out).not.toHaveProperty('replay_trusted')
    expect(out).not.toHaveProperty('untrusted')
    out.trials.forEach((t) => {
      expect(t).not.toHaveProperty('trusted')
      expect(t).not.toHaveProperty('agreement')
    })
  })
})
