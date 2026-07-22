// Batch 2 decomposition (capabilityFetchRunner.mjs, 555 lines -> split;
// runCapabilityFetch was 59 lines, over the 50-line function limit).
// Fetch-root/manifest-path preparation, the per-run attempt-id sequence, and
// the final atomic manifest write extracted verbatim — the "receipt
// construction" plumbing runCapabilityFetch composes its three adapters
// around. Already characterized indirectly through
// capabilityFetchRunner.test.mjs's "atomically writes the manifest with
// owner:'orchestrator'" test (drives this same code through
// runCapabilityFetch, unchanged and still passing); this file adds direct
// coverage through the new module's own public export surface.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, existsSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { prepareFetchPaths, makeAttemptIdSequence, writeCapabilityFetchManifest } from '../../lib/capability/capabilityFetchManifest.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'fetch-manifest-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

describe('prepareFetchPaths', () => {
  it('derives fetchRoot/manifestPath from runDir + featureId and creates fetchRoot', async () => {
    const runDir = join(dir, 'run')
    const { fetchRoot, manifestPath } = await prepareFetchPaths(runDir, 'BCIN-1')
    expect(fetchRoot).toBe(join(runDir, 'context', 'capability_fetch_BCIN-1'))
    expect(manifestPath).toBe(join(runDir, 'context', 'capability_fetch_manifest_BCIN-1.json'))
    expect(existsSync(fetchRoot)).toBe(true)
  })

  it('is idempotent (recursive mkdir) when the directory already exists', async () => {
    const runDir = join(dir, 'run')
    await prepareFetchPaths(runDir, 'BCIN-1')
    await expect(prepareFetchPaths(runDir, 'BCIN-1')).resolves.toBeDefined()
  })
})

describe('makeAttemptIdSequence', () => {
  it('produces att-1, att-2, ... in order', () => {
    const nextAttemptId = makeAttemptIdSequence()
    expect(nextAttemptId()).toBe('att-1')
    expect(nextAttemptId()).toBe('att-2')
    expect(nextAttemptId()).toBe('att-3')
  })

  it('each call to makeAttemptIdSequence starts a fresh, independent counter', () => {
    const a = makeAttemptIdSequence()
    const b = makeAttemptIdSequence()
    expect(a()).toBe('att-1')
    expect(a()).toBe('att-2')
    expect(b()).toBe('att-1')
  })
})

describe('writeCapabilityFetchManifest', () => {
  it('writes an owner:"orchestrator" manifest atomically, with no leftover temp files', async () => {
    const manifestPath = join(dir, 'capability_fetch_manifest_BCIN-1.json')
    const attempts = [{ attempt_id: 'att-1', tool: 'confluence-search', status: 'empty' }]
    const manifest = await writeCapabilityFetchManifest({ manifestPath, reference: 'Sorting', attempts })
    expect(manifest).toEqual({ schema_version: 1, owner: 'orchestrator', reference: 'Sorting', attempts })
    const onDisk = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(onDisk).toEqual(manifest)
    expect(readdirSync(dir).filter((f) => f.includes('.tmp'))).toEqual([])
  })
})
