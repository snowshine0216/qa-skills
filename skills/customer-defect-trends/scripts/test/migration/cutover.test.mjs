import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cutover } from '../../lib/migration/cutover.mjs'
import { listMigrationEvents } from '../../lib/migration/events.mjs'
import { overlayAcceptsPath } from '../../lib/migration/paths.mjs'
import { readCurrent } from '../../lib/refresh/pointer.mjs'
import { refreshLockPath } from '../../lib/refresh/lock.mjs'
import { canAutoAccept } from '../../lib/review/authorization.mjs'
import { reviewEventsPath } from '../../lib/review/events.mjs'
import {
  FROM_SNAPSHOT,
  TO_SNAPSHOT,
  baselineBundle,
  plantAuditFiles,
  plantOutputRoot,
  shadowBundle,
} from './fixtures/bundles.mjs'

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-migration-cutover-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const plantPair = async (outputRoot) => {
  await plantOutputRoot(outputRoot, { snapshotId: FROM_SNAPSHOT, bundle: baselineBundle() })
  await plantOutputRoot(outputRoot, {
    snapshotId: TO_SNAPSHOT,
    bundle: shadowBundle(),
    pointer: false,
  })
  return plantAuditFiles(outputRoot)
}

describe('cutover', () => {
  it('points CURRENT at toSnapshotId, appends an event, and does not enable auto-accept', async () => {
    const outputRoot = tempRoot()
    const planted = await plantPair(outputRoot)
    writeFileSync(refreshLockPath(outputRoot), `${JSON.stringify({ pid: 1 }, null, 2)}\n`)
    const lockBefore = readFileSync(refreshLockPath(outputRoot), 'utf8')
    const result = await cutover({
      outputRoot,
      fromSnapshotId: FROM_SNAPSHOT,
      toSnapshotId: TO_SNAPSHOT,
      authorization: null,
      now: '2026-09-08T12:00:00.000Z',
    })
    const current = await readCurrent(outputRoot)
    expect(current.snapshotId).toBe(TO_SNAPSHOT)
    expect(current).not.toHaveProperty('canAutoAccept')
    expect(result.canAutoAccept).toBe(false)
    expect(result.certifiedAutomaticGroups).toEqual([])
    expect(canAutoAccept({ auth: result.authorization })).toBe(false)
    const events = await listMigrationEvents(outputRoot)
    expect(events).toHaveLength(1)
    expect(events[0].action).toBe('cutover')
    expect(events[0].fromSnapshotId).toBe(FROM_SNAPSHOT)
    expect(events[0].toSnapshotId).toBe(TO_SNAPSHOT)
    expect(readFileSync(overlayAcceptsPath(outputRoot), 'utf8')).toBe(planted.overlayLine)
    expect(readFileSync(reviewEventsPath(outputRoot), 'utf8')).toBe(planted.reviewLine)
    expect(readFileSync(refreshLockPath(outputRoot), 'utf8')).toBe(lockBefore)
  })

  it('REF-09 spirit: a missing target leaves CURRENT on fromSnapshotId', async () => {
    const outputRoot = tempRoot()
    await plantOutputRoot(outputRoot, { snapshotId: FROM_SNAPSHOT, bundle: baselineBundle() })
    const planted = await plantAuditFiles(outputRoot)
    const before = readFileSync(join(outputRoot, 'CURRENT.json'), 'utf8')
    await expect(cutover({
      outputRoot,
      fromSnapshotId: FROM_SNAPSHOT,
      toSnapshotId: 'snap-missing',
      authorization: null,
    })).rejects.toThrow(/missing/)
    expect(readFileSync(join(outputRoot, 'CURRENT.json'), 'utf8')).toBe(before)
    expect((await readCurrent(outputRoot)).snapshotId).toBe(FROM_SNAPSHOT)
    expect(await listMigrationEvents(outputRoot)).toEqual([])
    expect(readFileSync(overlayAcceptsPath(outputRoot), 'utf8')).toBe(planted.overlayLine)
    expect(existsSync(join(outputRoot, 'snapshots', 'snap-missing'))).toBe(false)
  })

  it('REF-12 spirit: cutover does not take refresh.lock and does not rewrite review events', async () => {
    const outputRoot = tempRoot()
    const planted = await plantPair(outputRoot)
    writeFileSync(refreshLockPath(outputRoot), '{"pid":999999}\n')
    await cutover({
      outputRoot,
      fromSnapshotId: FROM_SNAPSHOT,
      toSnapshotId: TO_SNAPSHOT,
      authorization: null,
    })
    expect(readFileSync(refreshLockPath(outputRoot), 'utf8')).toBe('{"pid":999999}\n')
    expect(readFileSync(reviewEventsPath(outputRoot), 'utf8')).toBe(planted.reviewLine)
  })
})
