import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { resolveCanonicalResult } from '../../lib/unit-commit/commitCanonicalResult.mjs'
import { projectAndPersistResult } from '../../lib/unit-commit/commitResultProjection.mjs'
import { attemptResultPath } from '../../lib/unit-commit/unitContainer.mjs'
import { commitUnit } from '../../lib/unit-commit/atomicUnitCommit.mjs'
import { canonicalResultSha256 } from '../../lib/unit-commit/currentGenerationFence.mjs'
const manifest = { coverage_contract_version: 2, checks: [], execution_units: [{ id: 'scenario-01' }] }
const digestOf = (value) => sha256Bytes(canonicalLeanJson(value))
const candidate = (fingerprint, overrides = {}) => ({
  schema_version: 'qbt-behavioral-candidate/v1', source: 'assertion',
  oracle: { description: 'Undo restores the moved selector', source_ref: 'qa-plan.md#S-1' },
  expected_behavior: 'Undo restores the selector', observed_behavior: 'Undo leaves the selector absent',
  reproduction_steps: ['Move selector', 'Undo'],
  evidence_refs: ['scenarios/scenario-01/screenshots/001-undo.png'],
  execution: { run_id: 'run-1', unit_kind: 'scenario', unit_id: 'scenario-01', generation: 1, source_fingerprint: fingerprint },
  scope: { environment_build: 'build-1', account: 'mstr1', prerequisite_ids: [] },
  confirmation: 'candidate', ...overrides,
})
async function seedAuthority(runDir, frozen = manifest) {
  const manifestDigest = digestOf(frozen)
  const policy = { schema_version: 'qbt-execution-policy/v1', run_id: 'run-1', mode: 'enforce', plan_digest: 'plan-1', manifest_digest: manifestDigest }
  const bindings = { schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: 'plan-1', manifest_digest: manifestDigest, bindings: [] }
  const policyDigest = digestOf(policy), bindingsDigest = digestOf(bindings)
  const prepared = join(runDir, 'context', 'execution-policy-prepared')
  const policyPath = join(prepared, `policy-${policyDigest}.json`)
  const bindingsPath = join(prepared, `bindings-${bindingsDigest}.json`)
  await mkdir(prepared, { recursive: true })
  await Promise.all([
    writeFile(join(runDir, 'run.json'), JSON.stringify({ run_id: 'run-1' })),
    writeFile(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(frozen)),
    writeFile(policyPath, canonicalLeanJson(policy)), writeFile(bindingsPath, canonicalLeanJson(bindings)),
  ])
  await writeFile(join(runDir, 'context', 'execution_policy_commit.json'), JSON.stringify({ schema_version: 'qbt-execution-policy-commit/v1', status: 'committed',
    publication_source: 'operator', policy_digest: policyDigest, bindings_digest: bindingsDigest, policy_path: policyPath, bindings_path: bindingsPath }))
  return manifestDigest
}
async function fixture({ result, generation = 1, withAuthority = true, frozen = manifest } = {}) {
  const runDir = await mkdtemp(join(tmpdir(), 'behavioral-evidence-'))
  const sessionOwnerDir = await mkdtemp(join(tmpdir(), 'behavioral-owner-'))
  const fingerprint = withAuthority ? await seedAuthority(runDir, frozen) : digestOf(frozen)
  const containerDir = join(runDir, 'scenarios', 'scenario-01')
  const outputPath = attemptResultPath(runDir, 'scenario', 'scenario-01', generation)
  const stagedDir = join(sessionOwnerDir, '.playwright-cli', 'scenario-01')
  await Promise.all([mkdir(join(containerDir, 'attempts', String(generation)), { recursive: true }),
    mkdir(stagedDir, { recursive: true })])
  await writeFile(outputPath, JSON.stringify(result ?? {
    scenario_id: 'scenario-01', status: 'fail', errors: [], behavioral_candidates: [candidate(fingerprint)],
  }))
  await writeFile(join(containerDir, 'result.json'), '{"scenario_id":"scenario-01","status":"pass"}')
  await writeFile(join(stagedDir, '001-undo.png'), 'current')
  await writeFile(join(runDir, 'events.jsonl'), `${JSON.stringify({ kind: 'scenario_start', id: 'scenario-01', scenario_id: 'scenario-01',
    attempt: generation, timestamp: '2020-01-01T00:00:00.000Z', output_path: outputPath })}\n`)
  return { runDir, sessionOwnerDir, containerDir, outputPath, fingerprint }
}
const admit = (f) => resolveCanonicalResult({
  runDir: f.runDir, kind: 'scenario', unitId: 'scenario-01', generation: 1,
  containerDir: f.containerDir, outputPath: f.outputPath, sessionOwnerDir: f.sessionOwnerDir,
})
describe('behavioral candidate evidence authority', () => {
  it('rejects an uncommitted replacement manifest even when the candidate matches it', async () => {
    const f = await fixture()
    const replacement = { ...manifest, replacement: true }
    const replacementDigest = digestOf(replacement)
    await writeFile(join(f.runDir, 'coverage_execution_manifest.json'), JSON.stringify(replacement))
    await writeFile(f.outputPath, JSON.stringify({ scenario_id: 'scenario-01', status: 'fail',
      behavioral_candidates: [candidate(replacementDigest)] }))
    const prior = await readFile(join(f.containerDir, 'result.json'), 'utf8')
    await expect(admit(f)).rejects.toMatchObject({
      code: expect.stringMatching(/BEHAVIORAL_CANDIDATE_INVALID|RESULT_INVALID/),
    })
    expect(await readFile(join(f.containerDir, 'result.json'), 'utf8')).toBe(prior)
    await writeFile(join(f.runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest))
    await writeFile(f.outputPath, JSON.stringify({ scenario_id: 'scenario-01', status: 'fail',
      behavioral_candidates: [candidate(f.fingerprint)] }))
    const pointerPath = join(f.runDir, 'context', 'execution_policy_commit.json')
    const pointer = JSON.parse(await readFile(pointerPath, 'utf8'))
    await writeFile(pointerPath, JSON.stringify({ ...pointer, schema_version: 'forged' }))
    const forgedPointer = await readFile(pointerPath, 'utf8')
    await expect(admit(f)).rejects.toMatchObject({ code: 'POLICY_COMMIT_INVALID' })
    expect(await readFile(pointerPath, 'utf8')).toBe(forgedPointer)
  })
  it.each([
    ['wrong run', (c) => ({ ...c, execution: { ...c.execution, run_id: 'run-2' } })],
    ['wrong unit', (c) => ({ ...c, execution: { ...c.execution, unit_id: 'scenario-02' } })],
    ['wrong generation', (c) => ({ ...c, execution: { ...c.execution, generation: 2 } })],
  ])('rejects %s identity before canonical promotion', async (_label, mutate) => {
    const f = await fixture()
    await writeFile(f.outputPath, JSON.stringify({ scenario_id: 'scenario-01', status: 'fail',
      behavioral_candidates: [mutate(candidate(f.fingerprint))] }))
    const prior = await readFile(join(f.containerDir, 'result.json'), 'utf8')
    await expect(admit(f)).rejects.toMatchObject({
      code: expect.stringMatching(/BEHAVIORAL_CANDIDATE_INVALID|RESULT_INVALID/),
    })
    expect(await readFile(join(f.containerDir, 'result.json'), 'utf8')).toBe(prior)
  })
  it('rejects wrong-generation and symlink attempt evidence', async () => {
    const f = await fixture()
    const outside = join(f.runDir, 'outside.json')
    const evidenceDir = join(f.containerDir, 'attempts', '1', 'evidence')
    await mkdir(evidenceDir, { recursive: true })
    await writeFile(outside, '{}')
    await symlink(outside, join(evidenceDir, 'linked.json'))
    const outsideDir = join(f.runDir, 'outside-checkpoints')
    await mkdir(outsideDir)
    await writeFile(join(outsideDir, 'escaped.json'), '{}')
    await symlink(outsideDir, join(f.containerDir, 'attempts', '1', 'checkpoints'))
    const cases = [
      'scenarios/scenario-01/attempts/2/evidence/wrong.json',
      'scenarios/scenario-01/attempts/1/evidence/linked.json',
      'scenarios/scenario-01/attempts/1/checkpoints/escaped.json',
    ]
    for (const ref of cases) {
      await writeFile(f.outputPath, JSON.stringify({ scenario_id: 'scenario-01', status: 'fail',
        behavioral_candidates: [candidate(f.fingerprint, { evidence_refs: [ref] })] }))
      await expect(admit(f)).rejects.toMatchObject({
        code: expect.stringMatching(/BEHAVIORAL_(CANDIDATE|EVIDENCE)_INVALID|RESULT_INVALID/),
      })
    }
  })
  it('rejects a same-basename staged screenshot older than the current booking', async () => {
    const f = await fixture()
    await writeFile(join(f.runDir, 'events.jsonl'), `${JSON.stringify({
      kind: 'scenario_start', id: 'scenario-01', scenario_id: 'scenario-01', attempt: 1,
      timestamp: '2030-01-01T00:00:00.000Z', output_path: f.outputPath,
    })}\n`)
    await expect(admit(f)).rejects.toMatchObject({ code: 'BEHAVIORAL_EVIDENCE_INVALID' })
  })
  it('keeps legacy absent and empty fields compatible but requires authority for nonempty candidates', async () => {
    for (const result of [{ scenario_id: 'scenario-01', status: 'pass' },
      { scenario_id: 'scenario-01', status: 'pass', behavioral_candidates: [] }]) {
      const f = await fixture({ result, withAuthority: false })
      await expect(admit(f)).resolves.toMatchObject({ result })
    }
    const f = await fixture({ withAuthority: false })
    await expect(admit(f)).rejects.toMatchObject({ code: 'BEHAVIORAL_CANDIDATE_INVALID' })
    const v1 = await fixture({ frozen: { coverage_contract_version: 1, units: ['scenario-01'] } })
    await expect(admit(v1)).resolves.toMatchObject({ behavioralAuthority: { runId: 'run-1' } })
  })
  it('uses the preflight snapshot during projection when on-disk authority changes', async () => {
    const f = await fixture()
    const admitted = await admit(f)
    await writeFile(join(f.runDir, 'run.json'), JSON.stringify({ run_id: 'mutated' }))
    await writeFile(join(f.runDir, 'coverage_execution_manifest.json'), JSON.stringify({ checks: 'forged' }))
    const projected = await projectAndPersistResult({
      runDir: f.runDir, containerDir: f.containerDir, kind: 'scenario', unitId: 'scenario-01',
      generation: 1, result: admitted.result, canonicalErrors: [],
      behavioralAuthority: admitted.behavioralAuthority,
    })
    expect(projected.behavioral_candidates).toHaveLength(1)
  })
  it('rejects nonempty projection without the preflight authority snapshot', async () => {
    const f = await fixture()
    const result = JSON.parse(await readFile(f.outputPath, 'utf8'))
    await expect(projectAndPersistResult({ runDir: f.runDir, containerDir: f.containerDir,
      kind: 'scenario', unitId: 'scenario-01', generation: 1, result, canonicalErrors: [] }))
      .rejects.toMatchObject({ code: 'BEHAVIORAL_CANDIDATE_INVALID' })
  })
  it('admits the canonical output fallback through the same preflight', async () => {
    const f = await fixture()
    const canonicalPath = join(f.containerDir, 'result.json'), result = JSON.parse(await readFile(f.outputPath, 'utf8'))
    await writeFile(canonicalPath, JSON.stringify(result))
    const commit = () => commitUnit({ runDir: f.runDir, kind: 'scenario', unitId: 'scenario-01',
      attempt: 1, generation: 1, outputPath: canonicalPath, sessionOwnerDir: f.sessionOwnerDir })
    await expect(commit()).resolves.toBeDefined()
    await rm(join(f.sessionOwnerDir, '.playwright-cli', 'scenario-01', '001-undo.png'))
    await expect(commit()).resolves.toBeDefined()
  })
  it('recommits only with exact terminal and evidence digests and rejects replaced bytes', async () => {
    const f = await fixture()
    const commitInput = { runDir: f.runDir, kind: 'scenario', unitId: 'scenario-01',
      attempt: 1, generation: 1, outputPath: f.outputPath, sessionOwnerDir: f.sessionOwnerDir }
    const interrupted = new Error('receipt published before terminal')
    await expect(commitUnit({ ...commitInput,
      _appendUnitEndEvent: async () => { throw interrupted } })).rejects.toBe(interrupted)
    const receiptPath = join(f.containerDir, 'attempts', '1', 'behavioral_evidence_receipt.json')
    const receiptBytes = await readFile(receiptPath, 'utf8')
    const receipt = JSON.parse(receiptBytes)
    expect(receipt).toMatchObject({ schema_version: 'qbt-behavioral-evidence-receipt/v1',
      unit_kind: 'scenario', unit_id: 'scenario-01', generation: 1 })
    const attemptBytes = await readFile(f.outputPath, 'utf8')
    const canonicalPath = join(f.containerDir, 'result.json')
    const canonicalBytes = await readFile(canonicalPath, 'utf8')
    const canonicalScreenshot = join(f.containerDir, 'screenshots', '001-undo.png')
    const canonicalScreenshotBytes = await readFile(canonicalScreenshot, 'utf8')
    const pinRoot = join(f.containerDir, 'attempts', '1', 'behavioral_screenshot_pins')
    const pinManifestPath = join(pinRoot, 'manifest.json')
    const pinManifestBytes = await readFile(pinManifestPath, 'utf8')
    const pinnedScreenshot = join(pinRoot, '001-undo.png')
    const pinnedBytes = await readFile(pinnedScreenshot, 'utf8')
    const terminalEvents = async () => (await readFile(join(f.runDir, 'events.jsonl'), 'utf8'))
      .trim().split('\n').map((line) => JSON.parse(line))
      .filter((event) => event.kind === 'scenario_end' && event.scenario_id === 'scenario-01'
        && event.attempt === 1)
    expect(await terminalEvents()).toHaveLength(0)
    expect(receipt).toMatchObject({
      admitted_result_sha256: canonicalResultSha256(JSON.parse(attemptBytes)),
      result_sha256: canonicalResultSha256(JSON.parse(canonicalBytes)),
      evidence: [{ ref: 'scenarios/scenario-01/screenshots/001-undo.png',
        sha256: sha256Bytes(canonicalScreenshotBytes) }],
    })
    await rm(join(f.sessionOwnerDir, '.playwright-cli', 'scenario-01', '001-undo.png'))
    await expect(commitUnit(commitInput)).resolves.toBeDefined()
    expect(await terminalEvents()).toEqual([expect.objectContaining({
      canonical_result_sha256: receipt.result_sha256,
    })])
    expect(await readFile(receiptPath, 'utf8')).toBe(receiptBytes)
    expect(await readFile(pinManifestPath, 'utf8')).toBe(pinManifestBytes)
    expect(await readFile(pinnedScreenshot, 'utf8')).toBe(pinnedBytes)
    expect(await readFile(canonicalScreenshot, 'utf8')).toBe(canonicalScreenshotBytes)

    await writeFile(f.outputPath, JSON.stringify({ ...JSON.parse(attemptBytes), status: 'blocked' }))
    await expect(commitUnit(commitInput)).rejects.toMatchObject({ code: 'BEHAVIORAL_EVIDENCE_INVALID' })
    expect(await readFile(canonicalPath, 'utf8')).toBe(canonicalBytes)
    await writeFile(f.outputPath, attemptBytes)
    await writeFile(receiptPath, JSON.stringify({ ...JSON.parse(receiptBytes), result_sha256: 'f'.repeat(64) }))
    await expect(admit(f)).rejects.toMatchObject({ code: 'BEHAVIORAL_EVIDENCE_INVALID' })
    await writeFile(receiptPath, receiptBytes)
    await writeFile(canonicalScreenshot, 'replaced')
    await expect(commitUnit(commitInput)).rejects.toMatchObject({ code: 'BEHAVIORAL_EVIDENCE_INVALID' })
    await writeFile(canonicalScreenshot, canonicalScreenshotBytes)
    await writeFile(pinnedScreenshot, 'replaced-pin')
    await expect(commitUnit(commitInput)).rejects.toMatchObject({ code: 'BEHAVIORAL_EVIDENCE_INVALID' })
  })
  it('recommits projected behavioral result after staging cleanup without digest conflict', async () => {
    const f = await fixture()
    const seeded = JSON.parse(await readFile(f.outputPath, 'utf8'))
    const { errors: _omitted, ...rawResult } = seeded
    await writeFile(f.outputPath, JSON.stringify(rawResult))

    await commitUnit({ runDir: f.runDir, kind: 'scenario', unitId: 'scenario-01',
      attempt: 1, generation: 1, outputPath: f.outputPath, sessionOwnerDir: f.sessionOwnerDir })
    const canonicalPath = join(f.containerDir, 'result.json')
    const canonicalBytes = await readFile(canonicalPath, 'utf8')
    const canonicalResult = JSON.parse(canonicalBytes)
    expect(canonicalResult.errors).toEqual([])
    const receiptPath = join(f.containerDir, 'attempts', '1', 'behavioral_evidence_receipt.json')
    const receipt = JSON.parse(await readFile(receiptPath, 'utf8'))
    expect(receipt).toMatchObject({
      result_sha256: canonicalResultSha256(canonicalResult),
      admitted_result_sha256: canonicalResultSha256(rawResult),
    })
    const events = (await readFile(join(f.runDir, 'events.jsonl'), 'utf8')).trim()
      .split('\n').map((line) => JSON.parse(line))
    expect(events).toContainEqual(expect.objectContaining({
      kind: 'scenario_end', attempt: 1,
      canonical_result_sha256: receipt.result_sha256,
    }))

    await rm(join(f.sessionOwnerDir, '.playwright-cli', 'scenario-01', '001-undo.png'))
    await expect(commitUnit({ runDir: f.runDir, kind: 'scenario', unitId: 'scenario-01',
      attempt: 1, generation: 1, outputPath: f.outputPath, sessionOwnerDir: f.sessionOwnerDir }))
      .resolves.toBeDefined()

    await writeFile(f.outputPath, JSON.stringify({ ...rawResult, status: 'blocked' }))
    await expect(commitUnit({ runDir: f.runDir, kind: 'scenario', unitId: 'scenario-01',
      attempt: 1, generation: 1, outputPath: f.outputPath, sessionOwnerDir: f.sessionOwnerDir }))
      .rejects.toMatchObject({ code: 'BEHAVIORAL_EVIDENCE_INVALID' })
    expect(await readFile(canonicalPath, 'utf8')).toBe(canonicalBytes)

    await writeFile(f.outputPath, JSON.stringify(rawResult))
    const tamperedCanonicalBytes = JSON.stringify({ ...canonicalResult, status: 'blocked' })
    await writeFile(canonicalPath, tamperedCanonicalBytes)
    await expect(commitUnit({ runDir: f.runDir, kind: 'scenario', unitId: 'scenario-01',
      attempt: 1, generation: 1, outputPath: f.outputPath, sessionOwnerDir: f.sessionOwnerDir }))
      .rejects.toMatchObject({ code: 'BEHAVIORAL_EVIDENCE_INVALID' })
    expect(await readFile(canonicalPath, 'utf8')).toBe(tamperedCanonicalBytes)
  })
  it('rejects tampered canonical result before promotion when staging remains', async () => {
    const f = await fixture()
    await commitUnit({ runDir: f.runDir, kind: 'scenario', unitId: 'scenario-01',
      attempt: 1, generation: 1, outputPath: f.outputPath, sessionOwnerDir: f.sessionOwnerDir })
    const canonicalPath = join(f.containerDir, 'result.json')
    const canonicalResult = JSON.parse(await readFile(canonicalPath, 'utf8'))
    const tamperedBytes = JSON.stringify({ ...canonicalResult, status: 'blocked' })
    await writeFile(canonicalPath, tamperedBytes)

    await expect(commitUnit({ runDir: f.runDir, kind: 'scenario', unitId: 'scenario-01',
      attempt: 1, generation: 1, outputPath: f.outputPath, sessionOwnerDir: f.sessionOwnerDir }))
      .rejects.toMatchObject({ code: 'BEHAVIORAL_EVIDENCE_INVALID' })
    expect(await readFile(canonicalPath, 'utf8')).toBe(tamperedBytes)
  })
  it('replays pinned screenshot despite later staged replacement', async () => {
    const f = await fixture()
    await commitUnit({ runDir: f.runDir, kind: 'scenario', unitId: 'scenario-01',
      attempt: 1, generation: 1, outputPath: f.outputPath, sessionOwnerDir: f.sessionOwnerDir })
    const canonicalScreenshot = join(f.containerDir, 'screenshots', '001-undo.png')
    const canonicalBytes = await readFile(canonicalScreenshot, 'utf8')
    const receiptPath = join(f.containerDir, 'attempts', '1', 'behavioral_evidence_receipt.json')
    const receiptBytes = await readFile(receiptPath, 'utf8')
    const stagedScreenshot = join(f.sessionOwnerDir, '.playwright-cli', 'scenario-01', '001-undo.png')
    await writeFile(stagedScreenshot, 'tampered-stage')

    await expect(commitUnit({ runDir: f.runDir, kind: 'scenario', unitId: 'scenario-01',
      attempt: 1, generation: 1, outputPath: f.outputPath, sessionOwnerDir: f.sessionOwnerDir }))
      .resolves.toBeDefined()
    expect(await readFile(canonicalScreenshot, 'utf8')).toBe(canonicalBytes)
    expect(await readFile(receiptPath, 'utf8')).toBe(receiptBytes)
  })
})
