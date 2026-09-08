import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { writeCurrent } from '../../lib/refresh/pointer.mjs'
import { resolvePublishedRoot, resolveRecordsRoot } from '../../lib/refresh/resolve.mjs'
import { snapshotDir } from '../../lib/refresh/store.mjs'
import { tempRoot } from './harness.mjs'

const dirs = []
const outputRoot = () => tempRoot(dirs)

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('resolvePublishedRoot', () => {
  it('uses the campaign root when CURRENT is missing', async () => {
    const root = outputRoot()
    const resolved = await resolvePublishedRoot(root)
    expect(resolved).toEqual({
      outputRoot: root,
      publishedRoot: root,
      current: null,
    })
  })

  it('pins publishedRoot to snapshots/<id> when CURRENT has a snapshotId', async () => {
    const root = outputRoot()
    const current = await writeCurrent(root, {
      snapshotId: '2026-09-07T12-00-00-000Z',
      reviewRevision: 3,
    })
    const resolved = await resolvePublishedRoot(root)
    expect(resolved.outputRoot).toBe(root)
    expect(resolved.publishedRoot).toBe(snapshotDir(root, current.snapshotId))
    expect(resolved.current).toMatchObject({
      snapshotId: '2026-09-07T12-00-00-000Z',
      reviewRevision: 3,
    })
  })
})

describe('resolveRecordsRoot', () => {
  it('uses a staging dir that has records/ and no CURRENT', async () => {
    const staging = outputRoot()
    mkdirSync(join(staging, 'records'), { recursive: true })
    writeFileSync(join(staging, 'records', 'BCFR-T001.json'), '{}\n')
    const resolved = await resolveRecordsRoot(staging)
    expect(resolved.current).toBeNull()
    expect(resolved.publishedRoot).toBe(staging)
  })

  it('resolves CURRENT on a campaign root even when legacy records/ also exist', async () => {
    const root = outputRoot()
    mkdirSync(join(root, 'records'), { recursive: true })
    writeFileSync(join(root, 'records', 'legacy.json'), '{}\n')
    await writeCurrent(root, { snapshotId: 'snap-live', reviewRevision: 1 })
    const resolved = await resolveRecordsRoot(root)
    expect(resolved.publishedRoot).toBe(snapshotDir(root, 'snap-live'))
    expect(resolved.current.snapshotId).toBe('snap-live')
  })
})
