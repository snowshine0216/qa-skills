import { mkdtemp, mkdir, readFile, readdir, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { assessCommitResult } from '../../lib/unit-commit/commitResultValidation.mjs'
import { projectAndPersistResult } from '../../lib/unit-commit/commitResultProjection.mjs'
import { resolveCanonicalResult } from '../../lib/unit-commit/commitCanonicalResult.mjs'
import {
  commitUnitScreenshots,
  prepareBehavioralScreenshotPins,
} from '../../lib/unit-commit/commitScreenshotPhase.mjs'
import { commitBehavioralEvidenceReceipt } from '../../lib/exploration/behavioralCandidateEvidence.mjs'
import { attemptResultPath } from '../../lib/unit-commit/unitContainer.mjs'

const coverageManifest = { coverage_contract_version: 2, checks: [], execution_units: [{ id: 'scenario-01' }] }
const sourceFingerprint = sha256Bytes(canonicalLeanJson(coverageManifest))
const candidate = (overrides = {}) => ({
  schema_version: 'qbt-behavioral-candidate/v1', source: 'assertion',
  oracle: { description: 'Undo restores the moved selector', source_ref: 'qa-plan.md#S-1' },
  expected_behavior: 'Undo restores the selector', observed_behavior: 'Undo leaves the selector absent',
  reproduction_steps: ['Move selector', 'Undo'],
  evidence_refs: ['scenarios/scenario-01/screenshots/001-undo.png'],
  execution: { run_id: 'run-1', unit_kind: 'scenario', unit_id: 'scenario-01', generation: 1,
    source_fingerprint: sourceFingerprint },
  scope: { environment_build: 'build-1', account: 'mstr1', prerequisite_ids: ['fixture-1'] },
  confirmation: 'candidate', ...overrides,
})

async function seedAuthority(runDir, manifest = coverageManifest) {
  const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
  const policy = {
    schema_version: 'qbt-execution-policy/v1', run_id: 'run-1', mode: 'enforce',
    plan_digest: 'plan-1', manifest_digest: manifestDigest,
  }
  const bindings = {
    schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: 'plan-1',
    manifest_digest: manifestDigest, bindings: [],
  }
  const policyDigest = sha256Bytes(canonicalLeanJson(policy))
  const bindingsDigest = sha256Bytes(canonicalLeanJson(bindings))
  const preparedDir = join(runDir, 'context', 'execution-policy-prepared')
  const policyPath = join(preparedDir, `policy-${policyDigest}.json`)
  const bindingsPath = join(preparedDir, `bindings-${bindingsDigest}.json`)
  await mkdir(preparedDir, { recursive: true })
  await Promise.all([
    writeFile(join(runDir, 'run.json'), JSON.stringify({ run_id: 'run-1' })),
    writeFile(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest)),
    writeFile(policyPath, canonicalLeanJson(policy)),
    writeFile(bindingsPath, canonicalLeanJson(bindings)),
  ])
  await writeFile(join(runDir, 'context', 'execution_policy_commit.json'), JSON.stringify({
    schema_version: 'qbt-execution-policy-commit/v1', status: 'committed',
    publication_source: 'operator', policy_digest: policyDigest, bindings_digest: bindingsDigest,
    policy_path: policyPath, bindings_path: bindingsPath,
  }))
  return { manifestDigest, policy }
}

async function seedAttempt({ runDir, result, generation = 1 }) {
  const containerDir = join(runDir, 'scenarios', 'scenario-01')
  const outputPath = attemptResultPath(runDir, 'scenario', 'scenario-01', generation)
  await mkdir(join(containerDir, 'attempts', String(generation)), { recursive: true })
  await writeFile(outputPath, JSON.stringify(result))
  return { containerDir, outputPath }
}

describe('scenario behavioral candidate commit', () => {
  it('rejects malformed or executor-confirmed candidates while accepting legacy absence', () => {
    expect(assessCommitResult({ status: 'pass' }, 'scenario').isValid).toBe(true)
    expect(assessCommitResult({ status: 'fail', behavioral_candidates: [candidate()] }, 'scenario').isValid).toBe(true)
    expect(assessCommitResult({ status: 'fail', behavioral_candidates: [candidate({ confirmation: 'confirmed' })] }, 'scenario'))
      .toMatchObject({ isValid: false, behavioralFailures: [expect.objectContaining({ code: 'BEHAVIORAL_CANDIDATE_MALFORMED' })] })
  })

  it('retains the validated generation and source fingerprint in canonical result.json', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'behavioral-commit-'))
    const containerDir = join(runDir, 'scenarios', 'scenario-01')
    await mkdir(containerDir, { recursive: true })
    await writeFile(join(runDir, 'run.json'), JSON.stringify({ run_id: 'run-1' }))
    await writeFile(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(coverageManifest))
    const result = { scenario_id: 'scenario-01', status: 'fail', errors: [], behavioral_candidates: [candidate()] }
    await writeFile(join(containerDir, 'result.json'), JSON.stringify(result))
    const projected = await projectAndPersistResult({
      runDir, containerDir, kind: 'scenario', unitId: 'scenario-01', generation: 1,
      result, canonicalErrors: [], behavioralAuthority: {
        runId: 'run-1', sourceFingerprint, run: { run_id: 'run-1' }, manifest: coverageManifest,
      },
    })
    expect(projected.behavioral_candidates).toEqual([candidate()])
    expect(JSON.parse(await readFile(join(containerDir, 'result.json'), 'utf8')).behavioral_candidates[0].execution)
      .toMatchObject({ generation: 1, source_fingerprint: sourceFingerprint })
  })

  it('rejects a forged source fingerprint against the frozen coverage manifest', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'behavioral-fingerprint-'))
    const containerDir = join(runDir, 'scenarios', 'scenario-01')
    await mkdir(containerDir, { recursive: true })
    await writeFile(join(runDir, 'run.json'), JSON.stringify({ run_id: 'run-1' }))
    await writeFile(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(coverageManifest))
    const result = { scenario_id: 'scenario-01', status: 'fail', errors: [],
      behavioral_candidates: [candidate({ execution: { ...candidate().execution,
        source_fingerprint: 'f'.repeat(64) } })] }
    await expect(projectAndPersistResult({
      runDir, containerDir, kind: 'scenario', unitId: 'scenario-01', generation: 1,
      result, canonicalErrors: [],
    })).rejects.toMatchObject({ code: 'BEHAVIORAL_CANDIDATE_INVALID' })
  })

  it('rejects executor confirmation before a fenced attempt replaces canonical result.json', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'behavioral-admission-'))
    const containerDir = join(runDir, 'scenarios', 'scenario-01')
    const attemptPath = attemptResultPath(runDir, 'scenario', 'scenario-01', 2)
    await mkdir(join(containerDir, 'attempts', '2'), { recursive: true })
    await writeFile(join(containerDir, 'result.json'), JSON.stringify({ scenario_id: 'scenario-01', status: 'pass' }))
    await writeFile(attemptPath, JSON.stringify({ scenario_id: 'scenario-01', status: 'fail',
      behavioral_candidates: [candidate({ confirmation: 'confirmed' })] }))
    await expect(resolveCanonicalResult({
      runDir, kind: 'scenario', unitId: 'scenario-01', generation: 2, containerDir,
      outputPath: attemptPath,
    })).rejects.toMatchObject({ code: 'RESULT_INVALID' })
    expect(JSON.parse(await readFile(join(containerDir, 'result.json'), 'utf8')).status).toBe('pass')
  })

  it('rejects forged behavioral fingerprint before canonical promotion', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'behavioral-preflight-fingerprint-'))
    const sessionOwnerDir = await mkdtemp(join(tmpdir(), 'behavioral-owner-'))
    await seedAuthority(runDir)
    const forged = candidate({ execution: { ...candidate().execution, source_fingerprint: 'f'.repeat(64) } })
    const { containerDir, outputPath } = await seedAttempt({
      runDir, result: { scenario_id: 'scenario-01', status: 'fail', behavioral_candidates: [forged] },
    })
    const canonicalPath = join(containerDir, 'result.json')
    const priorBytes = '{"scenario_id":"scenario-01","status":"pass"}'
    await writeFile(canonicalPath, priorBytes)
    const stagedDir = join(sessionOwnerDir, '.playwright-cli', 'scenario-01')
    await mkdir(stagedDir, { recursive: true })
    await writeFile(join(stagedDir, '001-undo.png'), 'current')

    await expect(resolveCanonicalResult({
      runDir, kind: 'scenario', unitId: 'scenario-01', generation: 1,
      containerDir, outputPath, sessionOwnerDir,
    })).rejects.toMatchObject({ code: 'BEHAVIORAL_CANDIDATE_INVALID' })
    expect(await readFile(canonicalPath, 'utf8')).toBe(priorBytes)
  })

  it('rejects missing or stale behavioral evidence before canonical promotion', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'behavioral-preflight-evidence-'))
    const sessionOwnerDir = await mkdtemp(join(tmpdir(), 'behavioral-owner-'))
    await seedAuthority(runDir)
    const { containerDir, outputPath } = await seedAttempt({
      runDir, result: { scenario_id: 'scenario-01', status: 'fail', behavioral_candidates: [candidate()] },
    })
    const canonicalPath = join(containerDir, 'result.json')
    const priorBytes = '{"scenario_id":"scenario-01","status":"pass"}'
    await writeFile(canonicalPath, priorBytes)
    await mkdir(join(containerDir, 'screenshots'), { recursive: true })
    await writeFile(join(containerDir, 'screenshots', '001-undo.png'), 'stale')

    await expect(resolveCanonicalResult({
      runDir, kind: 'scenario', unitId: 'scenario-01', generation: 1,
      containerDir, outputPath, sessionOwnerDir,
    })).rejects.toMatchObject({ code: 'BEHAVIORAL_EVIDENCE_INVALID' })
    expect(await readFile(canonicalPath, 'utf8')).toBe(priorBytes)
  })

  it('accepts current staged screenshot and exact attempt evidence', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'behavioral-preflight-current-'))
    const sessionOwnerDir = await mkdtemp(join(tmpdir(), 'behavioral-owner-'))
    const { manifestDigest } = await seedAuthority(runDir)
    const evidenceRefs = [
      'scenarios/scenario-01/screenshots/001-undo.png',
      'scenarios/scenario-01/attempts/1/evidence/assertion.json',
    ]
    const { containerDir, outputPath } = await seedAttempt({
      runDir, result: { scenario_id: 'scenario-01', status: 'fail',
        behavioral_candidates: [candidate({ evidence_refs: evidenceRefs })] },
    })
    const stagedDir = join(sessionOwnerDir, '.playwright-cli', 'scenario-01')
    const evidenceDir = join(containerDir, 'attempts', '1', 'evidence')
    await Promise.all([
      mkdir(stagedDir, { recursive: true }),
      mkdir(evidenceDir, { recursive: true }),
    ])
    await Promise.all([
      writeFile(join(stagedDir, '001-undo.png'), 'current'),
      writeFile(join(evidenceDir, 'assertion.json'), '{}'),
    ])
    await writeFile(join(runDir, 'events.jsonl'), `${JSON.stringify({
      kind: 'scenario_start', id: 'scenario-01', scenario_id: 'scenario-01', attempt: 1,
      timestamp: '2020-01-01T00:00:00.000Z', output_path: outputPath,
    })}\n`)

    const admitted = await resolveCanonicalResult({
      runDir, kind: 'scenario', unitId: 'scenario-01', generation: 1,
      containerDir, outputPath, sessionOwnerDir,
    })
    expect(admitted.behavioralAuthority).toMatchObject({
      runId: 'run-1', sourceFingerprint: manifestDigest,
    })
    expect(admitted.behavioralEvidence.refs).toEqual([...evidenceRefs].sort())
  })

  it('pins cited staged screenshot bytes across promotion and replay', async () => {
    const rejectedRunDir = await mkdtemp(join(tmpdir(), 'behavioral-pin-bounds-'))
    const rejectedOwnerDir = await mkdtemp(join(tmpdir(), 'behavioral-owner-'))
    await seedAuthority(rejectedRunDir)
    const tooManyRefs = Array.from({ length: 13 }, (_, index) => (
      `scenarios/scenario-01/screenshots/${String(index + 1).padStart(3, '0')}-evidence.png`
    ))
    const rejected = await seedAttempt({
      runDir: rejectedRunDir,
      result: { scenario_id: 'scenario-01', status: 'fail', behavioral_candidates: [candidate({ evidence_refs: tooManyRefs })] },
    })
    const priorBytes = '{"scenario_id":"scenario-01","status":"pass"}'
    await writeFile(join(rejected.containerDir, 'result.json'), priorBytes)
    const rejectedStaging = join(rejectedOwnerDir, '.playwright-cli', 'scenario-01')
    await mkdir(rejectedStaging, { recursive: true })
    await Promise.all(tooManyRefs.map((ref) => writeFile(join(rejectedStaging, ref.split('/').at(-1)), 'evidence')))
    await writeFile(join(rejectedRunDir, 'events.jsonl'), `${JSON.stringify({
      kind: 'scenario_start', id: 'scenario-01', scenario_id: 'scenario-01', attempt: 1,
      timestamp: '2020-01-01T00:00:00.000Z', output_path: rejected.outputPath,
    })}\n`)

    await expect(resolveCanonicalResult({
      runDir: rejectedRunDir, kind: 'scenario', unitId: 'scenario-01', generation: 1,
      containerDir: rejected.containerDir, outputPath: rejected.outputPath, sessionOwnerDir: rejectedOwnerDir,
    })).rejects.toMatchObject({ code: 'BEHAVIORAL_EVIDENCE_INVALID' })
    expect(await readFile(join(rejected.containerDir, 'result.json'), 'utf8')).toBe(priorBytes)

    const runDir = await mkdtemp(join(tmpdir(), 'behavioral-pin-replay-'))
    const sessionOwnerDir = await mkdtemp(join(tmpdir(), 'behavioral-owner-'))
    await seedAuthority(runDir)
    const result = { scenario_id: 'scenario-01', status: 'fail', behavioral_candidates: [candidate()] }
    const { containerDir, outputPath } = await seedAttempt({ runDir, result })
    const stagedDir = join(sessionOwnerDir, '.playwright-cli', 'scenario-01')
    await mkdir(stagedDir, { recursive: true })
    const stagedPath = join(stagedDir, '001-undo.png')
    await writeFile(stagedPath, 'inspected-bytes')
    await writeFile(join(runDir, 'events.jsonl'), `${JSON.stringify({
      kind: 'scenario_start', id: 'scenario-01', scenario_id: 'scenario-01', attempt: 1,
      timestamp: '2020-01-01T00:00:00.000Z', output_path: outputPath,
    })}\n`)

    const admitted = await resolveCanonicalResult({
      runDir, kind: 'scenario', unitId: 'scenario-01', generation: 1,
      containerDir, outputPath, sessionOwnerDir,
    })
    expect(admitted.behavioralEvidence.screenshotPins).toHaveLength(1)
    expect((await readFile(join(runDir, 'events.jsonl'), 'utf8')).includes('scenario_end')).toBe(false)
    await writeFile(stagedPath, 'replacement-after-preflight')

    const replay = await resolveCanonicalResult({
      runDir, kind: 'scenario', unitId: 'scenario-01', generation: 1,
      containerDir, outputPath, sessionOwnerDir,
    })
    await commitUnitScreenshots({
      sessionOwnerDir, runDir, kind: 'scenario', unitId: 'scenario-01', generation: 1,
      admittedPath: replay.admittedPath, parallel: false, projectedResult: replay.result,
      behavioralEvidence: replay.behavioralEvidence,
    })
    expect(await readFile(join(containerDir, 'screenshots', '001-undo.png'), 'utf8')).toBe('inspected-bytes')
    const receipt = await commitBehavioralEvidenceReceipt({
      runDir, kind: 'scenario', unitId: 'scenario-01', generation: 1,
      result: JSON.parse(await readFile(join(containerDir, 'result.json'), 'utf8')),
      behavioralAuthority: replay.behavioralAuthority, behavioralEvidence: replay.behavioralEvidence,
    })
    expect(receipt.evidence).toEqual([{
      ref: 'scenarios/scenario-01/screenshots/001-undo.png',
      sha256: sha256Bytes(Buffer.from('inspected-bytes')),
    }])
    expect((await readFile(join(runDir, 'events.jsonl'), 'utf8')).includes('scenario_end')).toBe(false)
    await expect(resolveCanonicalResult({
      runDir, kind: 'scenario', unitId: 'scenario-01', generation: 1,
      containerDir, outputPath, sessionOwnerDir,
    })).resolves.toMatchObject({ behavioralEvidence: { screenshotPins: [expect.objectContaining({
      sha256: sha256Bytes(Buffer.from('inspected-bytes')),
    })] } })
    await writeFile(replay.behavioralEvidence.screenshotPins[0].sourcePath, 'tampered-pin')
    await expect(resolveCanonicalResult({
      runDir, kind: 'scenario', unitId: 'scenario-01', generation: 1,
      containerDir, outputPath, sessionOwnerDir,
    })).rejects.toMatchObject({ code: 'BEHAVIORAL_EVIDENCE_INVALID' })
  })

  it('rejects a symlinked screenshot pin-root ancestor before writing outside the run', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'behavioral-pin-ancestor-'))
    const outsideDir = await mkdtemp(join(tmpdir(), 'behavioral-pin-outside-'))
    const stagedDir = await mkdtemp(join(tmpdir(), 'behavioral-pin-staged-'))
    const ref = 'scenarios/scenario-01/screenshots/001-undo.png'
    const sourcePath = join(stagedDir, '001-undo.png')
    await mkdir(join(runDir, 'scenarios', 'scenario-01', 'attempts'), { recursive: true })
    await symlink(outsideDir, join(runDir, 'scenarios', 'scenario-01', 'attempts', '1'), 'dir')
    await writeFile(sourcePath, 'inspected-bytes')

    await expect(prepareBehavioralScreenshotPins({
      runDir, kind: 'scenario', unitId: 'scenario-01', generation: 1,
      runId: 'run-1', admittedResultSha256: 'a'.repeat(64), screenshotRefs: [ref],
      allowCreate: true,
      loadEntries: async () => [{ ref, sourcePath, sourceStat: await stat(sourcePath) }],
    })).rejects.toMatchObject({ code: 'BEHAVIORAL_EVIDENCE_INVALID' })
    expect(await readdir(outsideDir)).toEqual([])
  })
})
