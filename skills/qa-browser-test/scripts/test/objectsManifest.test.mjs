import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  readObjectsManifest, writeObjectsManifest,
  updateEntryStatus, summarizeStatus, isValidStatus,
  STATUSES,
} from '../lib/objectsManifest.mjs'

describe('objectsManifest', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'om-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('readObjectsManifest returns null when file is missing', async () => {
    expect(await readObjectsManifest(runDir)).toBeNull()
  })

  it('updateEntryStatus returns a new manifest (immutability)', () => {
    const manifest = {
      strategy_objects: [{ name: 'A', status: 'pending' }],
      standalone_files: [],
    }
    const next = updateEntryStatus(manifest, 'A', { status: 'created' })
    expect(next).not.toBe(manifest)
    expect(manifest.strategy_objects[0].status).toBe('pending')
    expect(next.strategy_objects[0].status).toBe('created')
  })

  it('updateEntryStatus by name updates only the matching entry', () => {
    const manifest = {
      strategy_objects: [
        { name: 'A', status: 'pending' },
        { name: 'B', status: 'pending' },
      ],
      standalone_files: [{ name: 'C', status: 'pending' }],
    }
    const next = updateEntryStatus(manifest, 'B', { status: 'failed', errors: [{ code: 'X' }] })
    expect(next.strategy_objects[0].status).toBe('pending')
    expect(next.strategy_objects[1].status).toBe('failed')
    expect(next.strategy_objects[1].errors).toEqual([{ code: 'X' }])
    expect(next.standalone_files[0].status).toBe('pending')
  })

  it('updateEntryStatus also matches standalone_files entries by name', () => {
    const manifest = { strategy_objects: [], standalone_files: [{ name: 'data.csv', status: 'pending' }] }
    const next = updateEntryStatus(manifest, 'data.csv', { status: 'created' })
    expect(next.standalone_files[0].status).toBe('created')
  })

  it('summarizeStatus counts pending/in_progress/created/partial/failed', () => {
    const manifest = {
      strategy_objects: [
        { name: 'A', status: 'created' },
        { name: 'B', status: 'partial' },
        { name: 'C', status: 'pending' },
      ],
      standalone_files: [
        { name: 'D', status: 'failed' },
        { name: 'E', status: 'in_progress' },
      ],
    }
    expect(summarizeStatus(manifest)).toEqual({
      total: 5,
      pending: 1, in_progress: 1, created: 1, partial: 1, failed: 1,
    })
  })

  it('isValidStatus rejects unknown values', () => {
    expect(isValidStatus('created')).toBe(true)
    expect(isValidStatus('partial')).toBe(true)
    expect(isValidStatus('done')).toBe(false)
    expect(isValidStatus(undefined)).toBe(false)
  })

  it('STATUSES is the exhaustive enum list', () => {
    expect(STATUSES).toEqual(['pending', 'in_progress', 'created', 'partial', 'failed'])
  })

  it('writeObjectsManifest then readObjectsManifest roundtrips', async () => {
    const manifest = { strategy_objects: [{ name: 'A', status: 'created' }], standalone_files: [] }
    await writeObjectsManifest(runDir, manifest)
    expect(await readObjectsManifest(runDir)).toEqual(manifest)
  })
})
