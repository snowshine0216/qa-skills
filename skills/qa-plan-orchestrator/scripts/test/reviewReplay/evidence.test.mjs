import { mkdtemp, mkdir, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { deterministicObligationId } from '../../lib/spineEvidence/sourceObligations.mjs'
import { canonicalJsonBytes, sha256 } from '../../lib/spineEvidence/spineCoverageReceipt.mjs'
import { prepareSpineCoverageReceipt } from '../../lib/spineEvidence/prepareSpineCoverageReceipt.mjs'

const json = async (path, value) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, canonicalJsonBytes(value))
}

async function resolvedPacket(root) {
  const packet = join(root, 'packet')
  const context = join(packet, 'context')
  const sourceBytes = 'source resolves client applicability\n'
  const source = { source_id: 'src-resolution', source_family: 'jira', path: 'context/source.md', sha256: sha256(sourceBytes) }
  const sourceRef = { source_id: source.source_id, sha256: source.sha256, locator: 'line:1', quote: 'source resolves client applicability' }
  const obligation = { obligation_id: deterministicObligationId({ source_id: source.source_id, locator: sourceRef.locator,
    kind: 'operation', variant_key: 'resolve' }), kind: 'operation', variant_key: 'resolve', source_refs: [sourceRef],
    required_client_journey: { status: 'unresolved', surfaces: [], source_refs: [sourceRef] } }
  const manifest = { schema: 'qpo-spine-source-manifest/v1', feature_id: 'TEST-1', sources: [source] }
  const ledger = { schema: 'qpo-spine-source-obligations/v1', feature_id: 'TEST-1',
    source_manifest_sha256: sha256(canonicalJsonBytes(manifest)), sources: [source], obligations: [obligation] }
  const bindings = { bindings: [{ obligation_id: obligation.obligation_id, disposition: 'represented',
    targets: [{ dimension_id: 'flow', value: 'resolve' }] }] }
  const spine = { feature_key: 'TEST-1', dimensions: [{ id: 'flow', values: ['resolve'] }], interactions: [] }
  const sourceReview = { feature_id: 'TEST-1', status: 'needs_clarification', source_manifest_sha256: ledger.source_manifest_sha256,
    obligations_sha256: sha256(canonicalJsonBytes(ledger)), source_dispositions: [{ source_id: source.source_id, disposition: 'accepted' }],
    missing_families: [], findings: [] }
  const decisionSnapshot = { presence: 'absent', decisions: {} }
  const priorReview = { feature_id: 'TEST-1', status: 'needs_clarification', source_manifest_sha256: sha256(canonicalJsonBytes(manifest)),
    obligations_sha256: sha256(canonicalJsonBytes(ledger)), bindings_sha256: sha256(canonicalJsonBytes(bindings)),
    spine_sha256: sha256(canonicalJsonBytes(spine)), decisions_sha256: sha256(canonicalJsonBytes(decisionSnapshot)),
    source_review_sha256: sha256(canonicalJsonBytes(sourceReview)) }
  const coverage = { schema: 'qpo-spine-clarification-coverage/v1', mappings: [{ obligation_id: obligation.obligation_id,
    disposition: 'source_resolution', source_refs: [sourceRef], required_client_journey: obligation.required_client_journey,
    spine_review_sha256: sha256(canonicalJsonBytes(priorReview)) }] }
  await mkdir(context, { recursive: true })
  await Promise.all([
    writeFile(join(packet, source.path), sourceBytes), json(join(context, 'spine_source_manifest.json'), manifest),
    json(join(context, 'spine_source_obligations.json'), ledger), json(join(context, 'spine_obligation_bindings.json'), bindings),
    json(join(context, 'spine_source_review.json'), sourceReview), json(join(context, 'spine_obligation_review.json'), priorReview),
    json(join(context, 'spine_clarification_coverage.json'), coverage), json(join(packet, 'coverage_spine.json'), spine),
  ])
  const beforeReview = async ({ featureId, paths, digests, expectedReviewStatus }) => {
    await json(paths.spine_review, { feature_id: featureId, status: expectedReviewStatus, ...digests })
  }
  const receipt = await prepareSpineCoverageReceipt({ featureId: 'TEST-1', runDir: packet, beforeReview })
  const receiptPath = join(context, 'spine_coverage_receipt.json')
  await json(receiptPath, receipt)
  return { packet, receiptPath, spinePath: join(packet, 'coverage_spine.json'), coveragePath: join(context, 'spine_clarification_coverage.json'), coverage }
}

async function sourceRun(root) {
  const run = join(root, 'run')
  await mkdir(join(run, 'sources'), { recursive: true })
  await json(join(run, 'source_snapshot.json'), { schema_version: '1.0.0', feature_id: 'TEST-1',
    source_run_id: 'run-1', families: [], files: [] })
  return run
}

async function sourceRunWithEvidence(root) {
  const run = join(root, 'run-with-evidence')
  const bytes = 'verified source bytes\n'
  await mkdir(join(run, 'sources'), { recursive: true })
  await writeFile(join(run, 'sources', 'evidence.md'), bytes)
  await json(join(run, 'source_snapshot.json'), { schema_version: '1.0.0', feature_id: 'TEST-1',
    source_run_id: 'run-source', families: [{ id: 'jira', files: ['evidence.md'] }],
    files: [{ path: 'evidence.md', family: 'jira', bytes: bytes.length, sha256: sha256(bytes) }] })
  return { run, bytes, source: join(run, 'sources', 'evidence.md') }
}

async function nestedSourceRun(root, { finalSymlink = false } = {}) {
  const run = join(root, finalSymlink ? 'run-final-symlink' : 'run-nested')
  const bytes = 'nested verified source\n'
  const nested = join(run, 'sources', 'nested')
  await mkdir(nested, { recursive: true })
  const source = join(nested, 'evidence.md')
  if (finalSymlink) {
    const external = join(root, 'nested-external')
    await writeFile(external, bytes)
    await symlink(external, source)
  } else await writeFile(source, bytes)
  await json(join(run, 'source_snapshot.json'), { schema_version: '1.0.0', feature_id: 'TEST-1', source_run_id: 'nested-run',
    families: [{ id: 'jira', files: ['nested/evidence.md'] }],
    files: [{ path: 'nested/evidence.md', family: 'jira', bytes: bytes.length, sha256: sha256(bytes) }] })
  return { run, bytes }
}

async function barrierTask(start, mutate) {
  let signalEntered
  let release
  const entered = new Promise((resolve) => { signalEntered = resolve })
  const hold = new Promise((resolve) => { release = resolve })
  const task = start(async () => { signalEntered(); await hold })
  const reached = await Promise.race([entered.then(() => true), new Promise((resolve) => setTimeout(() => resolve(false), 2_000))])
  if (reached) await mutate()
  release()
  const result = await task
  expect(reached).toBe(true)
  return result
}

describe('review replay evidence', () => {
  it('rejects a symlinked packet authority root', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-packet-root-link-'))
    const authority = await resolvedPacket(root)
    const linkedRoot = join(root, 'packet-link')
    await symlink(authority.packet, linkedRoot, 'dir')
    const run = await sourceRun(root)
    const { freezeReviewInputs } = await import('../../lib/reviewReplay/evidence.mjs')

    await expect(freezeReviewInputs({ sourceRunDir: run, spinePacketRoot: linkedRoot,
      spineReceipt: join(linkedRoot, 'context', 'spine_coverage_receipt.json'),
      spineFile: join(linkedRoot, 'coverage_spine.json'), outputDir: join(root, 'out') }))
      .rejects.toThrow(/EVIDENCE_(ROOT|ANCESTOR)_UNSAFE/)
  })

  it('rejects a symlinked packet dependency ancestor', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-packet-ancestor-link-'))
    const authority = await resolvedPacket(root)
    const externalContext = join(root, 'external-context')
    await rename(join(authority.packet, 'context'), externalContext)
    await symlink(externalContext, join(authority.packet, 'context'), 'dir')
    const run = await sourceRun(root)
    const { freezeReviewInputs } = await import('../../lib/reviewReplay/evidence.mjs')

    await expect(freezeReviewInputs({ sourceRunDir: run, spinePacketRoot: authority.packet,
      spineReceipt: join(authority.packet, 'context', 'spine_coverage_receipt.json'),
      spineFile: authority.spinePath, outputDir: join(root, 'out') }))
      .rejects.toThrow(/EVIDENCE_ANCESTOR_UNSAFE/)
  })

  it('rejects a symlinked snapshot sources ancestor even when external bytes match the declared hash', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-source-ancestor-link-'))
    const source = await sourceRunWithEvidence(root)
    const externalSources = join(root, 'external-sources')
    await rename(join(source.run, 'sources'), externalSources)
    await symlink(externalSources, join(source.run, 'sources'), 'dir')
    const { copyVerifiedSourceSnapshot } = await import('../../lib/reviewReplay/evidence.mjs')

    await expect(copyVerifiedSourceSnapshot({ sourceRunDir: source.run, outputDir: join(root, 'out') }))
      .rejects.toThrow(/EVIDENCE_(ROOT|ANCESTOR)_UNSAFE/)
    expect(await readFile(join(externalSources, 'evidence.md'), 'utf8')).toBe(source.bytes)
  })

  it('rejects a nested final symlink and accepts normal nested directories', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-nested-source-'))
    const linked = await nestedSourceRun(root, { finalSymlink: true })
    const normal = await nestedSourceRun(root)
    const { copyVerifiedSourceSnapshot } = await import('../../lib/reviewReplay/evidence.mjs')

    await expect(copyVerifiedSourceSnapshot({ sourceRunDir: linked.run, outputDir: join(root, 'linked-out') }))
      .rejects.toThrow(/EVIDENCE_FINAL_UNSAFE/)
    await copyVerifiedSourceSnapshot({ sourceRunDir: normal.run, outputDir: join(root, 'normal-out') })
    expect(await readFile(join(root, 'normal-out', 'sources', 'nested', 'evidence.md'), 'utf8')).toBe(normal.bytes)
  })

  it.each(['overwrite', 'symlink'])('freezes already verified source bytes after a %s path swap', async (mode) => {
    const root = await mkdtemp(join(tmpdir(), 'review-source-barrier-'))
    const source = await sourceRunWithEvidence(root)
    const outputDir = join(root, 'out')
    const external = join(root, 'sensitive')
    await writeFile(external, 'sensitive external bytes\n')
    const { copyVerifiedSourceSnapshot } = await import('../../lib/reviewReplay/evidence.mjs')

    await barrierTask(
      (afterSourceVerification) => copyVerifiedSourceSnapshot({ sourceRunDir: source.run, outputDir,
        hooks: { afterSourceVerification } }),
      async () => {
        if (mode === 'symlink') { await rm(source.source); await symlink(external, source.source) }
        else await writeFile(source.source, 'changed after verification\n')
      },
    )

    expect(await readFile(join(outputDir, 'sources', 'evidence.md'), 'utf8')).toBe(source.bytes)
    expect(await readFile(external, 'utf8')).toBe('sensitive external bytes\n')
  })

  it.each(['overwrite', 'symlink'])('freezes verified receipt dependency bytes after a %s path swap', async (mode) => {
    const root = await mkdtemp(join(tmpdir(), 'review-receipt-barrier-'))
    const authority = await resolvedPacket(root)
    const run = await sourceRun(root)
    const original = await readFile(authority.spinePath)
    const external = join(root, 'sensitive-spine')
    await writeFile(external, 'sensitive external spine\n')
    const { freezeReviewInputs } = await import('../../lib/reviewReplay/evidence.mjs')

    const frozen = await barrierTask(
      (afterReceiptVerification) => freezeReviewInputs({ sourceRunDir: run, spinePacketRoot: authority.packet,
        spineReceipt: authority.receiptPath, spineFile: authority.spinePath, outputDir: join(root, 'out'),
        hooks: { afterReceiptVerification } }),
      async () => {
        if (mode === 'symlink') { await rm(authority.spinePath); await symlink(external, authority.spinePath) }
        else await writeFile(authority.spinePath, 'changed after verification\n')
      },
    )

    expect(await readFile(frozen.spinePath)).toEqual(original)
    expect(await readFile(external, 'utf8')).toBe('sensitive external spine\n')
  })

  it('accepts a clarification-resolved receipt with immutable pending source authority', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-evidence-'))
    const authority = await resolvedPacket(root)
    const run = await sourceRun(root)
    const { freezeReviewInputs } = await import('../../lib/reviewReplay/evidence.mjs')

    const frozen = await freezeReviewInputs({ sourceRunDir: run, spinePacketRoot: authority.packet,
      spineReceipt: authority.receiptPath, spineFile: authority.spinePath, outputDir: join(root, 'out') })
    expect(frozen.receipt.status).toBe('accepted')
    expect(frozen.receipt.dependencies.map(({ role }) => role)).toContain('source_resolution_review')
  })

  it('rejects stale clarification resolution bytes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-evidence-stale-'))
    const authority = await resolvedPacket(root)
    const run = await sourceRun(root)
    await json(authority.coveragePath, { ...authority.coverage, mappings: [{ ...authority.coverage.mappings[0], spine_review_sha256: 'forged' }] })
    const { freezeReviewInputs } = await import('../../lib/reviewReplay/evidence.mjs')

    await expect(freezeReviewInputs({ sourceRunDir: run, spinePacketRoot: authority.packet,
      spineReceipt: authority.receiptPath, spineFile: authority.spinePath, outputDir: join(root, 'out') }))
      .rejects.toThrow(/SPINE_RECEIPT_INVALID/)
  })
})
