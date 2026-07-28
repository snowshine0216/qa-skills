// skills/qa-browser-test/scripts/test/pipeline/initSeedIngestion.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ingestSeed, seedDebugFields } from '../../lib/pipeline/initSeedIngestion.mjs'
import { seedLockPath, seedNormalizedPath } from '../../lib/pipeline/initSeedLock.mjs'

const SEED = { dashboards: [{ name: 'DSH_A', purpose: 'p', creation_spec: { steps: ['s1'] } }] }
const TASK = { run_id: 'BCIN-1', inputs: { qa_plan: 'plan.md' } }

describe('seedDebugFields', () => {
  it('labels a seed with no schema_version as legacy', () => {
    expect(seedDebugFields('/s.json', {}).schema).toBe('legacy')
  })

  it('counts each collection, substituting 0 for absent ones', () => {
    expect(seedDebugFields('/s.json', { objects: [1, 2], chapters: [1] })).toMatchObject({
      seed_source: '/s.json',
      strategy_objects_count: 0,
      standalone_files_count: 0,
      objects_count: 2,
      chapters_count: 1,
      warnings: [],
    })
  })

  it('passes typed_index and warnings through untouched', () => {
    const normalized = { typed_index: { dashboard: ['DSH_A'] }, warnings: ['w1'] }
    expect(seedDebugFields('/s.json', normalized)).toMatchObject({
      typed_index: { dashboard: ['DSH_A'] },
      warnings: ['w1'],
    })
  })
})

describe('ingestSeed', () => {
  let runDir, sourcePath
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qabt-ingest-'))
    sourcePath = join(runDir, 'seed.json')
    writeFileSync(sourcePath, JSON.stringify(SEED))
  })
  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  it('returns the SAME task object when no seed was supplied', async () => {
    expect(await ingestSeed({ runDir }, TASK)).toBe(TASK)
  })

  it('returns the SAME task object when a lock already exists — resume does no work', async () => {
    // enforceSeedLock has already run by this point and owns the resume path; a
    // second ingestion here would re-copy and re-normalize on every resume.
    writeFileSync(seedLockPath(runDir), JSON.stringify(SEED))
    expect(await ingestSeed({ runDir, objectsToCreate: sourcePath }, TASK)).toBe(TASK)
  })

  it('does not overwrite an existing sidecar on the resume path', async () => {
    writeFileSync(seedLockPath(runDir), JSON.stringify(SEED))
    writeFileSync(seedNormalizedPath(runDir), '{"sentinel":true}')
    await ingestSeed({ runDir, objectsToCreate: sourcePath }, TASK)
    expect(readFileSync(seedNormalizedPath(runDir), 'utf8')).toBe('{"sentinel":true}')
  })

  it('copies the seed VERBATIM as the lock file', async () => {
    await ingestSeed({ runDir, objectsToCreate: sourcePath }, TASK)
    expect(readFileSync(seedLockPath(runDir), 'utf8')).toBe(JSON.stringify(SEED))
  })

  it('writes the normalized sidecar Stage 2 reads', async () => {
    await ingestSeed({ runDir, objectsToCreate: sourcePath }, TASK)
    const normalized = JSON.parse(readFileSync(seedNormalizedPath(runDir), 'utf8'))
    expect(normalized.strategy_objects.map(o => o.name)).toEqual(['DSH_A'])
  })

  it('records the seed under inputs, preserving the inputs already there', async () => {
    const next = await ingestSeed({ runDir, objectsToCreate: sourcePath }, TASK)
    expect(next.inputs).toEqual({ qa_plan: 'plan.md', objects_to_create_seed: 'objects_to_create.seed.json' })
  })

  it('records the RUN-DIR-RELATIVE filename, not the source path', async () => {
    const next = await ingestSeed({ runDir, objectsToCreate: sourcePath }, TASK)
    expect(next.inputs.objects_to_create_seed).toBe('objects_to_create.seed.json')
  })

  it('does not mutate the task it was given', async () => {
    const next = await ingestSeed({ runDir, objectsToCreate: sourcePath }, TASK)
    expect(next).not.toBe(TASK)
    expect(TASK.inputs).toEqual({ qa_plan: 'plan.md' })
  })

  it('tolerates a task with no inputs at all', async () => {
    const next = await ingestSeed({ runDir, objectsToCreate: sourcePath }, { run_id: 'X' })
    expect(next.inputs).toEqual({ objects_to_create_seed: 'objects_to_create.seed.json' })
  })

  it('names the source path when the seed is not parseable JSON', async () => {
    const bad = join(runDir, 'bad.json')
    writeFileSync(bad, '{not valid json')
    await expect(ingestSeed({ runDir, objectsToCreate: bad }, TASK))
      .rejects.toThrow(new RegExp(`Stage 1: seed file failed to parse as JSON \\(${bad}\\)`))
  })

  it('delegates shape rejection to assertSeedShape', async () => {
    const bad = join(runDir, 'empty.json')
    writeFileSync(bad, '{}')
    await expect(ingestSeed({ runDir, objectsToCreate: bad }, TASK))
      .rejects.toThrow(/no recognized top-level array/)
  })

  it('writes NO lock file when validation fails, so a corrected retry is clean', async () => {
    // The lock is what makes a run's seed permanent. Writing it before validation
    // would make a bad seed unretryable without starting a fresh run.
    const bad = join(runDir, 'empty.json')
    writeFileSync(bad, '{}')
    await ingestSeed({ runDir, objectsToCreate: bad }, TASK).catch(() => {})
    expect(existsSync(seedLockPath(runDir))).toBe(false)
    expect(existsSync(seedNormalizedPath(runDir))).toBe(false)
  })

  it('surfaces a sub-object-v1 structural failure as a Stage 1 validation error', async () => {
    // Without the early parseMatrix call this throws raw from deep inside
    // objectMatrixDispatch.mjs, with no hint that the seed is what is wrong.
    const bad = join(runDir, 'matrix.json')
    writeFileSync(bad, JSON.stringify({ schema_version: 'sub-object-v1', objects: [{ nonsense: true }] }))
    await expect(ingestSeed({ runDir, objectsToCreate: bad }, TASK))
      .rejects.toThrow(/Stage 1: sub-object-v1 seed validation failed/)
  })

  it('writes no lock file when the matrix validation fails either', async () => {
    const bad = join(runDir, 'matrix.json')
    writeFileSync(bad, JSON.stringify({ schema_version: 'sub-object-v1', objects: [{ nonsense: true }] }))
    await ingestSeed({ runDir, objectsToCreate: bad }, TASK).catch(() => {})
    expect(existsSync(seedLockPath(runDir))).toBe(false)
  })
})
