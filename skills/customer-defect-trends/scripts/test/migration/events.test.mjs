import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { digestOf } from '../../lib/delivery/digest.mjs'
import {
  appendMigrationEvent,
  buildMigrationEvent,
  listMigrationEvents,
  migrationEventsPath,
} from '../../lib/migration/events.mjs'
import { overlayAcceptsPath, shadowReportPath } from '../../lib/migration/paths.mjs'
import { MIGRATION_EVENT_SCHEMA_VERSION } from '../../lib/migration/schema.mjs'

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-migration-events-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('migration paths', () => {
  it('pins events, overlay accepts, and the shadow report under the output root', () => {
    expect(migrationEventsPath('/tmp/out')).toBe(join('/tmp/out', 'migration', 'events.jsonl'))
    expect(overlayAcceptsPath('/tmp/out')).toBe(join('/tmp/out', 'overlay-accepts.jsonl'))
    expect(shadowReportPath('/tmp/shadow')).toBe(join('/tmp/shadow', 'migration', 'shadow-report.json'))
  })
})

describe('migration events jsonl', () => {
  it('appends schemaVersion, action, from/to snapshot ids, at, and reportDigest', async () => {
    const outputRoot = tempRoot()
    const body = {
      action: 'cutover',
      fromSnapshotId: 'snap-a',
      toSnapshotId: 'snap-b',
      at: '2026-09-08T00:00:00.000Z',
    }
    const event = buildMigrationEvent({
      ...body,
      reportDigest: digestOf(body),
    })
    expect(event.schemaVersion).toBe(MIGRATION_EVENT_SCHEMA_VERSION)
    expect(event.action).toBe('cutover')
    expect(event.reportDigest).toBe(digestOf(body))
    await appendMigrationEvent(outputRoot, event)
    const path = migrationEventsPath(outputRoot)
    expect(path.replace(/\\/g, '/')).toMatch(/\/migration\/events\.jsonl$/)
    const listed = await listMigrationEvents(outputRoot)
    expect(listed).toHaveLength(1)
    expect(listed[0]).toEqual(event)
    expect(readFileSync(path, 'utf8').trim()).toBe(JSON.stringify(event))
  })
})
