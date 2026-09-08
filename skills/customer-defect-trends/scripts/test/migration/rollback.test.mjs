import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cutover } from '../../lib/migration/cutover.mjs'
import { listMigrationEvents } from '../../lib/migration/events.mjs'
import { overlayAcceptsPath } from '../../lib/migration/paths.mjs'
import { rollback } from '../../lib/migration/rollback.mjs'
import { readCurrent } from '../../lib/refresh/pointer.mjs'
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
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-migration-rollback-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('rollback', () => {
  it('restores CURRENT to toSnapshotId, appends action rollback, and preserves jsonl bytes', async () => {
    const outputRoot = tempRoot()
    await plantOutputRoot(outputRoot, { snapshotId: FROM_SNAPSHOT, bundle: baselineBundle() })
    await plantOutputRoot(outputRoot, {
      snapshotId: TO_SNAPSHOT,
      bundle: shadowBundle(),
      pointer: false,
    })
    const planted = await plantAuditFiles(outputRoot)
    await cutover({
      outputRoot,
      fromSnapshotId: FROM_SNAPSHOT,
      toSnapshotId: TO_SNAPSHOT,
      authorization: null,
      now: '2026-09-08T12:00:00.000Z',
    })
    expect((await readCurrent(outputRoot)).snapshotId).toBe(TO_SNAPSHOT)
    const result = await rollback({
      outputRoot,
      toSnapshotId: FROM_SNAPSHOT,
      now: '2026-09-08T13:00:00.000Z',
    })
    expect(result.event.action).toBe('rollback')
    expect(result.canAutoAccept).toBe(false)
    expect((await readCurrent(outputRoot)).snapshotId).toBe(FROM_SNAPSHOT)
    const events = await listMigrationEvents(outputRoot)
    expect(events.map((event) => event.action)).toEqual(['cutover', 'rollback'])
    expect(events[1].toSnapshotId).toBe(FROM_SNAPSHOT)
    expect(readFileSync(overlayAcceptsPath(outputRoot), 'utf8')).toBe(planted.overlayLine)
    expect(readFileSync(reviewEventsPath(outputRoot), 'utf8')).toBe(planted.reviewLine)
    expect(readFileSync(join(outputRoot, 'overlay-accepts.jsonl'), 'utf8')).toBe(planted.overlayLine)
  })

  it('refuses a missing rollback target and leaves CURRENT unchanged', async () => {
    const outputRoot = tempRoot()
    await plantOutputRoot(outputRoot, { snapshotId: FROM_SNAPSHOT, bundle: baselineBundle() })
    const before = readFileSync(join(outputRoot, 'CURRENT.json'), 'utf8')
    await expect(rollback({ outputRoot, toSnapshotId: 'snap-missing' })).rejects.toThrow(/missing/)
    expect(readFileSync(join(outputRoot, 'CURRENT.json'), 'utf8')).toBe(before)
  })
})
