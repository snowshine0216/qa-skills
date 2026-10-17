import { expect, it } from 'vitest'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { freezeReviewInputs } from '../../lib/reviewReplay/evidence.mjs'
import { loadVerifiedSpineProjectionInputs } from '../../lib/spineEvidence/spineProjectionIo.mjs'
import { writeProjectionPacket } from '../spineEvidence/fixtures/projectionFixture.mjs'

it('freezes and strictly verifies projected replay authority without task/run stamps', async () => {
  const root = await mkdtemp(join(tmpdir(), 'replay-unstamped-authority-'))
  try {
    const packet = join(root, 'packet'), source = join(root, 'source')
    await writeProjectionPacket(packet)
    await mkdir(source)
    await writeFile(join(source, 'source_snapshot.json'), JSON.stringify({ schema_version: '1.0.0', feature_id: 'FIX-1', families: [], files: [] }))
    const frozen = await freezeReviewInputs({ sourceRunDir: source, spinePacketRoot: packet,
      spineFile: join(packet, 'coverage_spine.json'), spineReceipt: join(packet, 'context/spine_coverage_receipt.json'), outputDir: join(root, 'replay') })
    const read = () => loadVerifiedSpineProjectionInputs({ runDir: frozen.authorityRoot, receiptPath: frozen.receiptPath,
      expectedFeatureId: 'FIX-1', requireConventionalEquality: false })
    expect((await read()).checkedProjection).toMatchObject({ ok: true, mode: 'projected' })
    await rm(frozen.receiptPath)
    await expect(read()).rejects.toThrow()
  } finally { await rm(root, { recursive: true, force: true }) }
})
