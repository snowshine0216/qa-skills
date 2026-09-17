import { describe, expect, it, onTestFinished } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { buildCasePacket } from '../../lib/investigation/casePacket.mjs'
import { readOriginSources } from '../../lib/http/originSources.mjs'
import { appendLineageEdge } from '../../lib/introduction/history.mjs'
import { snapshotDir } from '../../lib/refresh/store.mjs'
import { publishCasePacket, readCasePacket } from '../../lib/refresh/caseEvidence.mjs'
import { HASH_REF, PENDING, customer, seedCampaign } from '../http/fixtures/origins.mjs'

const NODE_IDS = ['customer', 'change', 'artifact', 'tests', 'investigation', 'action']

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const stable = (value) => (Array.isArray(value)
  ? value.map(stable)
  : isObject(value)
    ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]))
    : value)
const semanticDigest = (packet) => {
  const { caseRevision: _ignored, ...context } = packet.context
  return createHash('sha256').update(JSON.stringify(stable({ ...packet, context }))).digest('hex')
}
const bytesDigest = (bytes) => createHash('sha256').update(bytes).digest('hex')

const tempCampaign = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-case-evidence-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

const packetOf = (caseKey, context, summary) => buildCasePacket({
  caseKey,
  context,
  complaint: { summary, reportBuild: '25.12', behaviorContract: null },
  source: null,
})

const caseRoot = (outputRoot, snapshotId, key) => join(
  snapshotDir(outputRoot, snapshotId), 'evidence', 'cases', key,
)

describe('versioned case publication', () => {
  it('case versions are pinned across publication', async () => {
    const outputRoot = tempCampaign()
    await seedCampaign(outputRoot, { records: [customer('TEST-PIN1'), customer(PENDING)] })
    const origin = await readOriginSources({ outputRoot })
    const first = await publishCasePacket({
      outputRoot, packet: packetOf('TEST-PIN1', origin.context, 'pinned revision alpha'),
      expectedContext: origin.context,
    })
    expect(first.error).toBeUndefined()
    const second = await publishCasePacket({
      outputRoot, packet: packetOf('TEST-PIN1', origin.context, 'pinned revision beta'),
      expectedContext: origin.context,
    })
    expect(second.error).toBeUndefined()
    expect(second.pointer.caseRevision).not.toBe(first.pointer.caseRevision)
    const pinned = await readCasePacket({
      outputRoot, snapshotId: origin.context.snapshotId, caseKey: 'TEST-PIN1',
      caseRevision: first.pointer.caseRevision,
    })
    expect(pinned.error).toBeUndefined()
    expect(pinned.packet.context.caseRevision).toBe(first.pointer.caseRevision)
    expect(pinned.packet.complaint.summary).toContain('alpha')
    expect(pinned.packet.nodes.map((node) => node.id)).toEqual(NODE_IDS)
    const current = await readCasePacket({
      outputRoot, snapshotId: origin.context.snapshotId, caseKey: 'TEST-PIN1',
    })
    expect(current.packet.context.caseRevision).toBe(second.pointer.caseRevision)
    expect(current.packet.complaint.summary).toContain('beta')
  })

  it('failed case refresh preserves previous packet', async () => {
    const outputRoot = tempCampaign()
    await seedCampaign(outputRoot, { records: [customer('TEST-KEEP'), customer(PENDING)] })
    const origin = await readOriginSources({ outputRoot })
    const published = await publishCasePacket({
      outputRoot, packet: packetOf('TEST-KEEP', origin.context, 'keep previous packet'),
      expectedContext: origin.context,
    })
    const root = caseRoot(outputRoot, origin.context.snapshotId, 'TEST-KEEP')
    const versionPath = join(root, 'versions', `${published.pointer.caseRevision}.json`)
    const pointerPath = join(root, 'current.json')
    const versionBytes = readFileSync(versionPath)
    const pointerBytes = readFileSync(pointerPath)
    await appendLineageEdge(outputRoot, {
      key: PENDING, source: null, decision: 'unknown', evidenceRefs: [HASH_REF],
    })
    const failed = await publishCasePacket({
      outputRoot, packet: packetOf('TEST-KEEP', origin.context, 'should not replace'),
      expectedContext: origin.context,
    })
    expect(failed.error).toBeDefined()
    expect(failed.error).not.toBeUndefined()
    const current = await readCasePacket({
      outputRoot, snapshotId: origin.context.snapshotId, caseKey: 'TEST-KEEP',
    })
    expect(current.packet.context.caseRevision).toBe(published.pointer.caseRevision)
    expect(current.packet.complaint.summary).toContain('keep previous')
    expect(readFileSync(versionPath).equals(versionBytes)).toBe(true)
    const pointer = JSON.parse(readFileSync(pointerPath, 'utf8'))
    expect(pointer.caseRevision).toBe(published.pointer.caseRevision)
    expect(pointer.lastAttempt?.status).toBe('failed')
    expect(Buffer.from(JSON.stringify(pointer)).equals(pointerBytes)).toBe(false)
    expect(current.packet.complaint.summary).not.toContain('should not replace')
  })

  it('case publication validates semantic revision and final bytes independently', async () => {
    const outputRoot = tempCampaign()
    await seedCampaign(outputRoot, { records: [customer('TEST-HASH')] })
    const origin = await readOriginSources({ outputRoot })
    const built = packetOf('TEST-HASH', origin.context, 'independent digest fixture')
    const published = await publishCasePacket({
      outputRoot, packet: built, expectedContext: origin.context,
    })
    expect(published.error).toBeUndefined()
    const root = caseRoot(outputRoot, origin.context.snapshotId, 'TEST-HASH')
    const versionPath = join(root, 'versions', `${published.pointer.caseRevision}.json`)
    const pointerPath = join(root, 'current.json')
    const bytes = readFileSync(versionPath)
    const stored = JSON.parse(bytes.toString('utf8'))
    expect(published.pointer.caseRevision).toBe(semanticDigest(stored))
    expect(published.pointer.artifactDigest).toBe(bytesDigest(bytes))
    expect(published.pointer.caseRevision).not.toBe(published.pointer.artifactDigest)
    expect(published.pointer.schemaVersion).toBe('case-current-pointer/v1')
    const pointer = JSON.parse(readFileSync(pointerPath, 'utf8'))
    await writeJsonAtomic(pointerPath, { ...pointer, artifactDigest: 'e'.repeat(64) })
    const artifactMismatch = await readCasePacket({
      outputRoot, snapshotId: origin.context.snapshotId, caseKey: 'TEST-HASH',
    })
    expect(artifactMismatch.error).toBe('case_materialization_corrupt')
    await writeJsonAtomic(pointerPath, pointer)
    await writeJsonAtomic(pointerPath, { ...pointer, caseRevision: 'f'.repeat(64) })
    const revisionMismatch = await readCasePacket({
      outputRoot, snapshotId: origin.context.snapshotId, caseKey: 'TEST-HASH',
    })
    expect(revisionMismatch.error).toBe('case_materialization_corrupt')
    await writeJsonAtomic(pointerPath, pointer)
    writeFileSync(versionPath, `${bytes.toString('utf8')} `)
    const byteMismatch = await readCasePacket({
      outputRoot, snapshotId: origin.context.snapshotId, caseKey: 'TEST-HASH',
      caseRevision: published.pointer.caseRevision,
    })
    expect(byteMismatch.error).toBe('case_materialization_corrupt')
  })
})
