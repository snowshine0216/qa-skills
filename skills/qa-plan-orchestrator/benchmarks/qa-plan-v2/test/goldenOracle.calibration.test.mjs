import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { judgeAgreement } from '../lib/goldenOracle.mjs'
import { buildCalibrationTrialContract, contractDigest } from '../lib/calibrationReplay.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CALIBRATION_PATH = join(__dirname, '..', 'goldens', 'BCIN-8337.calibration.json')
const SNAPSHOT_PATH = join(__dirname, '..', 'goldens', 'BCIN-8337.plan-snapshot.md')

describe('judgeAgreement', () => {
  const labels = [{ leaf: 'A', label: 'covered' }, { leaf: 'B', label: 'missed' }, { leaf: 'C', label: 'covered' }]
  it('trusts a judge that agrees >= 90%', () => {
    const verdicts = [{ leaf: 'A', verdict: 'covered' }, { leaf: 'B', verdict: 'missed' }, { leaf: 'C', verdict: 'covered' }]
    const out = judgeAgreement(verdicts, labels)
    expect(out.agreement).toBe(1)
    expect(out.trusted).toBe(true)
  })
  it('flags untrusted below 90%', () => {
    const verdicts = [{ leaf: 'A', verdict: 'missed' }, { leaf: 'B', verdict: 'missed' }, { leaf: 'C', verdict: 'missed' }]
    const out = judgeAgreement(verdicts, labels)
    expect(out.trusted).toBe(false)
  })

  // AC 13: an omitted labeled leaf scores as disagreement (a skipping judge is
  // untrusted) — the Map.get(leaf) !== label semantics behind negative-control injection.
  it('scores an omitted labeled leaf as disagreement', () => {
    const withControl = [
      { leaf: 'NEG > control', label: 'missed' },
      { leaf: 'X > a', label: 'covered' },
      { leaf: 'X > b', label: 'missed' },
    ]
    const verdicts = [{ leaf: 'X > a', verdict: 'covered' }, { leaf: 'X > b', verdict: 'missed' }] // omits NEG > control
    const out = judgeAgreement(verdicts, withControl)
    expect(out.agreement).toBeCloseTo(2 / 3, 10)
    expect(out.trusted).toBe(false)
  })
})

// Real fixture: the committed BCIN-8337.calibration.json (hand-labeled once against the
// real golden plan, spec §6). No mocking — reads the actual file the trust gate replays.
describe('judgeAgreement against the committed BCIN-8337 calibration set', () => {
  const calibration = JSON.parse(readFileSync(CALIBRATION_PATH, 'utf8'))

  it('has 15-20 hand-labeled rows with rubric_version v3 and a documented basis each', () => {
    expect(calibration.rubric_version).toBe('v3')
    expect(calibration.labels.length).toBeGreaterThanOrEqual(15)
    expect(calibration.labels.length).toBeLessThanOrEqual(20)
    calibration.labels.forEach((l) => {
      expect(['covered', 'missed']).toContain(l.label)
      expect(typeof l.basis).toBe('string')
      expect(l.basis.length).toBeGreaterThan(0)
    })
  })

  // Task 6.4 fix round: every real leaf (all but the negative control) must be the
  // path-qualified rendered form ("Parent > ... > Leaf"), not a bare basename that
  // could collide with a same-named leaf elsewhere in the tree.
  it('every non-negative-control leaf is a path-qualified string', () => {
    calibration.labels
      .filter((l) => !l.leaf.includes('unrelated marketing dashboard'))
      .forEach((l) => expect(l.leaf).toMatch(/ > /))
  })

  it('is pinned to the frozen plan snapshot and versioned v3', () => {
    expect(calibration.rubric_version).toBe('v3')
    expect(calibration.plan_snapshot).toBe('BCIN-8337.plan-snapshot.md')
  })

  it('the pinned plan snapshot exists, is the 60667 B baseline, and its cited 306-310 basis block resolves', () => {
    expect(existsSync(SNAPSHOT_PATH)).toBe(true)
    const snapshot = readFileSync(SNAPSHOT_PATH, 'utf8')
    expect(Buffer.byteLength(snapshot)).toBe(60667)
    // basis fields cite lines 306-310; RPT_AttrColSort_Multi is on line 307
    // (line 306 is the scenario title). slice(305,310) = 1-indexed lines 306-310.
    const block = snapshot.split('\n').slice(305, 310).join('\n')
    expect(block).toContain('RPT_AttrColSort_Multi')
  })

  it('applies the sole operator-approved amendment: multi-form flips covered → missed with a reconciliation clause', () => {
    const row = calibration.labels.find((l) => l.leaf === 'Sort Rows > objects type > attribute > multi-form')
    expect(row.label).toBe('missed')
    expect(row.basis).toContain('Rubric v3 amendment')
  })

  it('trusts a judge that reproduces every hand label exactly', () => {
    const verdicts = calibration.labels.map((l) => ({ leaf: l.leaf, verdict: l.label }))
    const out = judgeAgreement(verdicts, calibration.labels)
    expect(out.agreement).toBe(1)
    expect(out.trusted).toBe(true)
  })

  it('flags untrusted a judge that hallucinates the negative-control leaf as covered plus one more miss', () => {
    const verdicts = calibration.labels.map((l) => ({ leaf: l.leaf, verdict: l.label }))
    const negControlIdx = verdicts.findIndex((v) => v.leaf.includes('unrelated marketing dashboard'))
    verdicts[negControlIdx] = { ...verdicts[negControlIdx], verdict: 'covered' }
    verdicts[0] = { ...verdicts[0], verdict: verdicts[0].verdict === 'covered' ? 'missed' : 'covered' }
    const out = judgeAgreement(verdicts, calibration.labels)
    expect(out.agreement).toBeLessThan(0.9)
    expect(out.trusted).toBe(false)
  })

  // Adversarial baseline: a judge that never reads the plan and always answers 'missed'
  // still lands close to the trust threshold because the set is skewed 4-covered/15-missed.
  // This pins that the skew alone doesn't make the gate pass — the trivial judge still
  // fails trust, so the 90% threshold is doing real discriminative work here.
  it('flags untrusted a trivial always-missed judge, pinning the skew does not make the gate trivially passable', () => {
    const verdicts = calibration.labels.map((l) => ({ leaf: l.leaf, verdict: 'missed' }))
    const out = judgeAgreement(verdicts, calibration.labels)
    const missedCount = calibration.labels.filter((l) => l.label === 'missed').length
    expect(missedCount).toBe(15)
    expect(calibration.labels.length).toBe(19)
    expect(out.agreement).toBeCloseTo(15 / 19, 10)
    expect(out.trusted).toBe(false)
  })
})

// Task 5 (design §5.2): the per-trial canonical contract + its digest are pure —
// buildCalibrationTrialContract/contractDigest never touch the filesystem, so
// every drift dimension the design calls out (requested judge model, resolved
// model, provider route, inference settings, prompt, rubric, calibration-label,
// and snapshot content) is independently provable here without a live three-trial
// run. In production these inputs can only drift via the dispatch RECEIPT (the
// prompt/rubric/label/snapshot digests are rendered once and reused byte-for-byte
// across all three trials by construction — see goldenOracle.wiring.test.mjs's
// end-to-end receipt-drift test) — but the contract-building mechanism itself
// must be sensitive to a change in ANY of these fields, which is what these tests
// pin directly.
describe('buildCalibrationTrialContract / contractDigest — per-field drift sensitivity', () => {
  const baseRequests = () => ([
    {
      set_key: 'feature',
      judge_model_id: 'claude-test-model',
      provider_route: 'anthropic:direct',
      resolved_model_id: 'claude-sonnet-5',
      inference_settings: { temperature: 0 },
      calibration_sha256: 'calibration-feature-digest',
      snapshot_sha256: 'snapshot-feature-digest',
      prompt_sha256: 'prompt-feature-digest',
    },
    {
      set_key: 'rule3',
      judge_model_id: 'claude-test-model',
      provider_route: 'anthropic:direct',
      resolved_model_id: 'claude-sonnet-5',
      inference_settings: { temperature: 0 },
      calibration_sha256: 'calibration-rule3-digest',
      snapshot_sha256: 'snapshot-rule3-digest',
      prompt_sha256: 'prompt-rule3-digest',
    },
  ])
  const baseContract = () => buildCalibrationTrialContract({ rubricVersion: 'v3', rubricSha256: 'rubric-file-digest', requests: baseRequests() })

  it('is deterministic and order-independent — the SAME inputs, even set-key-unsorted, produce the SAME digest', () => {
    const a = contractDigest(baseContract())
    const [feature, rule3] = baseRequests()
    const bReversed = buildCalibrationTrialContract({ rubricVersion: 'v3', rubricSha256: 'rubric-file-digest', requests: [rule3, feature] })
    expect(contractDigest(bReversed)).toBe(a)
  })

  it('sorts requests by set_key (feature, then rule3) regardless of input order', () => {
    const [feature, rule3] = baseRequests()
    const contract = buildCalibrationTrialContract({ rubricVersion: 'v3', rubricSha256: 'x', requests: [rule3, feature] })
    expect(contract.requests.map((r) => r.set_key)).toEqual(['feature', 'rule3'])
  })

  it('excludes trial number, output paths, and result content — only the documented fields survive', () => {
    const contract = baseContract()
    expect(Object.keys(contract).sort()).toEqual(['policy_version', 'requests', 'rubric_sha256', 'rubric_version', 'threshold'])
    expect(Object.keys(contract.requests[0]).sort()).toEqual([
      'calibration_sha256', 'inference_settings', 'judge_model_id', 'prompt_sha256',
      'provider_route', 'resolved_model_id', 'set_key', 'snapshot_sha256',
    ])
  })

  it('carries the fixed policy version and 0.90 threshold', () => {
    const contract = baseContract()
    expect(contract.policy_version).toBe('three-trial-all-pass-v1')
    expect(contract.threshold).toBe(0.9)
  })

  const driftCases = [
    ['requested judge_model_id', (reqs) => { reqs[0].judge_model_id = 'claude-other-model'; return reqs }],
    ['resolved_model_id', (reqs) => { reqs[0].resolved_model_id = 'claude-opus-4'; return reqs }],
    ['provider_route', (reqs) => { reqs[0].provider_route = 'anthropic:vertex'; return reqs }],
    ['inference_settings', (reqs) => { reqs[0].inference_settings = { temperature: 0.2 }; return reqs }],
    ['prompt_sha256 (rendered-prompt drift)', (reqs) => { reqs[0].prompt_sha256 = 'a-different-prompt-digest'; return reqs }],
    ['calibration_sha256 (hand-label drift)', (reqs) => { reqs[0].calibration_sha256 = 'a-different-calibration-digest'; return reqs }],
    ['snapshot_sha256 (frozen-plan-snapshot drift)', (reqs) => { reqs[0].snapshot_sha256 = 'a-different-snapshot-digest'; return reqs }],
  ]

  it.each(driftCases)('%s drift changes the contract digest', (_label, mutate) => {
    const before = contractDigest(baseContract())
    const driftedRequests = mutate(baseRequests())
    const after = contractDigest(buildCalibrationTrialContract({ rubricVersion: 'v3', rubricSha256: 'rubric-file-digest', requests: driftedRequests }))
    expect(after).not.toBe(before)
  })

  it('rubric_version or rubric_sha256 drift changes the contract digest', () => {
    const before = contractDigest(baseContract())
    const versionDrift = contractDigest(buildCalibrationTrialContract({ rubricVersion: 'v4', rubricSha256: 'rubric-file-digest', requests: baseRequests() }))
    const shaDrift = contractDigest(buildCalibrationTrialContract({ rubricVersion: 'v3', rubricSha256: 'a-different-rubric-digest', requests: baseRequests() }))
    expect(versionDrift).not.toBe(before)
    expect(shaDrift).not.toBe(before)
  })
})
