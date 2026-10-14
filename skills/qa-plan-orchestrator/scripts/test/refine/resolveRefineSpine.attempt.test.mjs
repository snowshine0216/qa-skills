import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { resolveRefineSpine } from '../../lib/refine/resolveRefineSpine.mjs'
import { reviewSpineCoverageAttempt } from '../../lib/spineEvidence/reviewSpineCoverageAttempt.mjs'
import { spineCoverageBindingsAttemptPath } from '../../lib/spineEvidence/spineCoverageAttempt.mjs'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'

const FEATURE_ID = 'BCIN-REFINE-ATTEMPT'
const dirs = []
const json = (value) => `${JSON.stringify(value, null, 2)}\n`
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')

async function writeJson(path, value) {
  await writeFile(path, json(value))
}

async function seedStrictRun() {
  const runDir = await mkdtemp(join(tmpdir(), 'qpo-refine-attempt-'))
  dirs.push(runDir)
  const context = join(runDir, 'context')
  await mkdir(context, { recursive: true })
  const manifest = { schema: 'qpo-spine-source-manifest/v1', feature_id: FEATURE_ID, sources: [] }
  const ledger = {
    schema: 'qpo-spine-source-obligations/v1', feature_id: FEATURE_ID,
    source_manifest_sha256: hash(json(manifest)), sources: [], obligations: [],
  }
  const sourceReview = {
    feature_id: FEATURE_ID, status: 'accepted', source_manifest_sha256: ledger.source_manifest_sha256,
    obligations_sha256: hash(json(ledger)), source_dispositions: [], missing_families: [], findings: [],
  }
  const acceptedSpine = { feature_key: FEATURE_ID, dimensions: [], interactions: [], marker: 'accepted' }
  const acceptedBindings = { bindings: [], marker: 'accepted' }
  const attemptBindings = { bindings: [], marker: 'attempt' }
  const candidateSpine = { feature_key: FEATURE_ID, dimensions: [], interactions: [], marker: 'attempt' }
  await Promise.all([
    writeJson(join(runDir, 'task.json'), { feature_id: FEATURE_ID, spine_coverage_contract_version: 1 }),
    writeJson(join(runDir, 'coverage_spine.json'), acceptedSpine),
    writeJson(join(runDir, 'refine_spine_resolution.json'), candidateSpine),
    writeJson(join(context, 'spine_source_manifest.json'), manifest),
    writeJson(join(context, 'spine_source_obligations.json'), ledger),
    writeJson(join(context, 'spine_source_review.json'), sourceReview),
    writeJson(join(context, 'spine_obligation_bindings.json'), acceptedBindings),
    writeJson(spineCoverageBindingsAttemptPath(runDir), attemptBindings),
    writeJson(join(context, 'spine_coverage_receipt.json'), { status: 'accepted', marker: 'prior-receipt' }),
  ])
  return { runDir, acceptedSpine, acceptedBindings, attemptBindings, candidateSpine }
}

function validationResult(candidateSpine) {
  return {
    ok: true,
    spine: candidateSpine,
    diagnostics: { capabilityErrors: [], requiredConsumption: null, obligationErrors: [], warnings: [], errors: [] },
  }
}

async function writeSpineReview(paths, digests, status) {
  await writeJson(paths.spine_review, {
    feature_id: FEATURE_ID, status, ...digests,
    ...(status === 'changes_required' ? { findings: [{ code: 'reject_attempt' }] } : {}),
  })
}

afterEach(async () => {
  delete process.env.SPAWN_BRIDGE
  while (dirs.length) await rm(dirs.pop(), { recursive: true, force: true })
})

describe('resolveRefineSpine strict paired authority', () => {
  it('promotes reviewed spine and bindings attempts with their accepted receipt', async () => {
    const fixture = await seedStrictRun()
    const reviewAttempt = (args) => reviewSpineCoverageAttempt({
      ...args,
      beforeReview: ({ paths, digests }) => writeSpineReview(paths, digests, 'accepted'),
    })

    const outcome = await resolveRefineSpine(
      FEATURE_ID, fixture.runDir, { decision: {}, capabilityMatrixPaths: [], capabilitySlug: null },
      async () => validationResult(fixture.candidateSpine), reviewAttempt,
    )

    expect(outcome).toMatchObject({ refreshed: true, status: 'refreshed' })
    expect(JSON.parse(await readFile(join(fixture.runDir, 'coverage_spine.json'), 'utf8'))).toEqual(fixture.candidateSpine)
    expect(JSON.parse(await readFile(join(fixture.runDir, 'context', 'spine_obligation_bindings.json'), 'utf8'))).toEqual(fixture.attemptBindings)
    expect(JSON.parse(await readFile(join(fixture.runDir, 'context', 'spine_coverage_receipt.json'), 'utf8')))
      .toMatchObject({ status: 'accepted', feature_id: FEATURE_ID })
  })

  it('retains prior accepted spine, bindings, and receipt when review rejects the attempt', async () => {
    const fixture = await seedStrictRun()
    const receiptPath = join(fixture.runDir, 'context', 'spine_coverage_receipt.json')
    const priorReceipt = await readFile(receiptPath, 'utf8')
    process.env.SPAWN_BRIDGE = 'orchestrator'
    const reviewAttempt = (args) => reviewSpineCoverageAttempt({
      ...args,
      beforeReview: ({ paths, digests }) => writeSpineReview(paths, digests, 'changes_required'),
    })

    await expect(resolveRefineSpine(
      FEATURE_ID, fixture.runDir, { decision: {}, capabilityMatrixPaths: [], capabilitySlug: null },
      async () => validationResult(fixture.candidateSpine), reviewAttempt,
    )).rejects.toBeInstanceOf(OrchestratorSpawnSignal)

    expect(JSON.parse(await readFile(join(fixture.runDir, 'coverage_spine.json'), 'utf8'))).toEqual(fixture.acceptedSpine)
    expect(JSON.parse(await readFile(join(fixture.runDir, 'context', 'spine_obligation_bindings.json'), 'utf8'))).toEqual(fixture.acceptedBindings)
    expect(await readFile(receiptPath, 'utf8')).toBe(priorReceipt)
  })

  it('rolls back all accepted authority when paired promotion fails partway', async () => {
    const fixture = await seedStrictRun()
    const receiptPath = join(fixture.runDir, 'context', 'spine_coverage_receipt.json')
    const priorReceipt = await readFile(receiptPath, 'utf8')
    const reviewAttempt = async () => {
      await writeJson(join(fixture.runDir, 'coverage_spine.json'), fixture.candidateSpine)
      await writeJson(join(fixture.runDir, 'context', 'spine_obligation_bindings.json'), fixture.attemptBindings)
      await writeJson(receiptPath, { status: 'accepted', marker: 'partial-new-receipt' })
      throw new Error('simulated receipt promotion failure')
    }

    await expect(resolveRefineSpine(
      FEATURE_ID, fixture.runDir, { decision: {}, capabilityMatrixPaths: [], capabilitySlug: null },
      async () => validationResult(fixture.candidateSpine), reviewAttempt,
    )).rejects.toThrow(/simulated receipt promotion failure/)

    expect(JSON.parse(await readFile(join(fixture.runDir, 'coverage_spine.json'), 'utf8'))).toEqual(fixture.acceptedSpine)
    expect(JSON.parse(await readFile(join(fixture.runDir, 'context', 'spine_obligation_bindings.json'), 'utf8'))).toEqual(fixture.acceptedBindings)
    expect(await readFile(receiptPath, 'utf8')).toBe(priorReceipt)
  })

  it('falls back to the current spine only while the receipt is pending clarification', async () => {
    const fixture = await seedStrictRun()
    await writeJson(join(fixture.runDir, 'context', 'spine_coverage_receipt.json'), { status: 'pending_clarification', marker: 'pending' })
    const reviewAttempt = (args) => reviewSpineCoverageAttempt({
      ...args,
      beforeReview: ({ paths, digests }) => writeSpineReview(paths, digests, 'accepted'),
    })
    const outcome = await resolveRefineSpine(
      FEATURE_ID, fixture.runDir, { decision: {}, capabilityMatrixPaths: [], capabilitySlug: null },
      async () => validationResult(fixture.candidateSpine), reviewAttempt,
    )
    expect(outcome).toMatchObject({ refreshed: true, status: 'refreshed' })

    // Same strict run, receipt no longer pending and not accepted: no fallback, it halts.
    const strictRun = await seedStrictRun()
    await rm(join(strictRun.runDir, 'context', 'spine_coverage_receipt.json'))
    await expect(resolveRefineSpine(
      FEATURE_ID, strictRun.runDir, { decision: {}, capabilityMatrixPaths: [], capabilitySlug: null },
      async () => validationResult(strictRun.candidateSpine), reviewAttempt,
    )).rejects.toThrow(/accepted spine receipt is missing/)
  })

  it.each([
    ['missing', null],
    ['rejected', { status: 'rejected', marker: 'rejected' }],
    ['corrupt JSON', '{not json'],
  ])('stays strict when the receipt is %s (no current-spine fallback)', async (_label, receipt) => {
    const fixture = await seedStrictRun()
    const receiptPath = join(fixture.runDir, 'context', 'spine_coverage_receipt.json')
    if (typeof receipt === 'string') await writeFile(receiptPath, receipt)
    else if (receipt) await writeJson(receiptPath, receipt)
    else await rm(receiptPath)
    let built = false
    await expect(resolveRefineSpine(
      FEATURE_ID, fixture.runDir, { decision: {}, capabilityMatrixPaths: [], capabilitySlug: null },
      async () => { built = true; return validationResult(fixture.candidateSpine) }, async () => { throw new Error('must not review') },
    )).rejects.toThrow(/accepted spine receipt is missing/)
    expect(built).toBe(false)
    expect(JSON.parse(await readFile(join(fixture.runDir, 'coverage_spine.json'), 'utf8'))).toEqual(fixture.acceptedSpine)
  })
})
