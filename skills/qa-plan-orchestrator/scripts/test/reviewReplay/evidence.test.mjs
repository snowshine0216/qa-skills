import { mkdtemp, mkdir, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { deterministicObligationId } from "../../lib/spineEvidence/sourceObligations.mjs"
import { canonicalJsonBytes, sha256 } from "../../lib/spineEvidence/spineCoverageReceipt.mjs"
import { prepareSpineCoverageReceipt } from "../../lib/spineEvidence/prepareSpineCoverageReceipt.mjs"
import { json, resolvedPacket, sourceRun, sourceRunWithEvidence, nestedSourceRun, barrierTask } from "./fixtures/evidence.mjs"

describe('review replay evidence', () => {
  it('rejects a symlinked packet authority root', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-packet-root-link-'))
    const authority = await resolvedPacket(root)
    const linkedRoot = join(root, 'packet-link')
    await symlink(authority.packet, linkedRoot, 'dir')
    const run = await sourceRun(root)
    const { freezeReviewInputs } = await import("../../lib/reviewReplay/evidence.mjs")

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
    const { freezeReviewInputs } = await import("../../lib/reviewReplay/evidence.mjs")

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
    const { copyVerifiedSourceSnapshot } = await import("../../lib/reviewReplay/evidence.mjs")

    await expect(copyVerifiedSourceSnapshot({ sourceRunDir: source.run, outputDir: join(root, 'out') }))
      .rejects.toThrow(/EVIDENCE_(ROOT|ANCESTOR)_UNSAFE/)
    expect(await readFile(join(externalSources, 'evidence.md'), 'utf8')).toBe(source.bytes)
  })

  it('rejects a nested final symlink and accepts normal nested directories', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-nested-source-'))
    const linked = await nestedSourceRun(root, { finalSymlink: true })
    const normal = await nestedSourceRun(root)
    const { copyVerifiedSourceSnapshot } = await import("../../lib/reviewReplay/evidence.mjs")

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
    const { copyVerifiedSourceSnapshot } = await import("../../lib/reviewReplay/evidence.mjs")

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
    const { freezeReviewInputs } = await import("../../lib/reviewReplay/evidence.mjs")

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
    const { freezeReviewInputs } = await import("../../lib/reviewReplay/evidence.mjs")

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
    const { freezeReviewInputs } = await import("../../lib/reviewReplay/evidence.mjs")

    await expect(freezeReviewInputs({ sourceRunDir: run, spinePacketRoot: authority.packet,
      spineReceipt: authority.receiptPath, spineFile: authority.spinePath, outputDir: join(root, 'out') }))
      .rejects.toThrow(/SPINE_RECEIPT_INVALID/)
  })
})

it('copies each already verified source to its exact receipt packet path and re-verifies it', async()=>{
 const root=await mkdtemp(join(tmpdir(),'replay-full-source-copy-'))
 const authority=await resolvedPacket(root);const run=await sourceRun(root)
 const {freezeReviewInputs}=await import("../../lib/reviewReplay/evidence.mjs")
 const {verifySpineCoverageReceipt}=await import("../../lib/spineEvidence/spineCoverageReceipt.mjs")
 const frozen=await freezeReviewInputs({sourceRunDir:run,spinePacketRoot:authority.packet,spineFile:authority.spinePath,spineReceipt:authority.receiptPath,outputDir:join(root,'out')})
 expect(await readFile(join(frozen.authorityRoot,'context/source.md'),'utf8')).toBe('source resolves client applicability\n')
 expect((await verifySpineCoverageReceipt({receipt:frozen.receipt,packetRoot:frozen.authorityRoot,expectedFeatureId:'TEST-1'})).failures).toEqual([])
})
