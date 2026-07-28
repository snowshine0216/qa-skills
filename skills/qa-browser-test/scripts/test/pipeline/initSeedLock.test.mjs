// skills/qa-browser-test/scripts/test/pipeline/initSeedLock.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { enforceSeedLock, seedLockPath, seedNormalizedPath } from '../../lib/pipeline/initSeedLock.mjs'

const SEED = { dashboards: [{ name: 'DSH_A', purpose: 'p', creation_spec: { steps: ['s1'] } }] }

describe('seed lock paths', () => {
  it('name the .seed. artifacts, NOT the bare objects_to_create.json', () => {
    // objects_to_create.json is a different (flagged legacy) artifact; the infix is
    // what keeps the two apart everywhere they are read.
    expect(seedLockPath('/run')).toBe('/run/objects_to_create.seed.json')
    expect(seedNormalizedPath('/run')).toBe('/run/objects_to_create.seed.normalized.json')
  })
})

describe('enforceSeedLock', () => {
  let runDir, sourcePath
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qabt-seedlock-'))
    sourcePath = join(runDir, 'seed.json')
    writeFileSync(sourcePath, JSON.stringify(SEED))
  })
  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  const lock = (content) => writeFileSync(seedLockPath(runDir), content)
  const readSidecar = () => readFileSync(seedNormalizedPath(runDir), 'utf8')

  it('is a no-op when no --objects-to-create was supplied', async () => {
    lock(JSON.stringify(SEED))
    await enforceSeedLock({ runDir }, 'RUN-1')
    expect(existsSync(seedNormalizedPath(runDir))).toBe(false)
  })

  it('is a no-op when nothing is locked yet — ingestion takes the first lock', async () => {
    await enforceSeedLock({ runDir, objectsToCreate: sourcePath }, 'RUN-1')
    expect(existsSync(seedLockPath(runDir))).toBe(false)
    expect(existsSync(seedNormalizedPath(runDir))).toBe(false)
  })

  it('rejects a seed whose bytes differ from the locked one', async () => {
    lock(JSON.stringify({ dashboards: [{ name: 'DSH_B' }] }))
    await expect(enforceSeedLock({ runDir, objectsToCreate: sourcePath }, 'RUN-1'))
      .rejects.toThrow(/seed already locked for this run/)
  })

  it('names the locked path and the remedy in the rejection', async () => {
    lock(JSON.stringify({ dashboards: [{ name: 'DSH_B' }] }))
    await expect(enforceSeedLock({ runDir, objectsToCreate: sourcePath }, 'RUN-1'))
      .rejects.toThrow(new RegExp(`\\(${seedLockPath(runDir)}\\)[\\s\\S]*Start a fresh run instead`))
  })

  it('compares BYTES, not parsed values — reformatted JSON is a different seed', async () => {
    lock(JSON.stringify(SEED, null, 2))
    await expect(enforceSeedLock({ runDir, objectsToCreate: sourcePath }, 'RUN-1'))
      .rejects.toThrow(/seed already locked/)
  })

  it('writes NO sidecar when it rejects', async () => {
    lock(JSON.stringify({ dashboards: [{ name: 'DSH_B' }] }))
    await enforceSeedLock({ runDir, objectsToCreate: sourcePath }, 'RUN-1').catch(() => {})
    expect(existsSync(seedNormalizedPath(runDir))).toBe(false)
  })

  it('leaves a VALID sidecar untouched when the seed matches', async () => {
    lock(JSON.stringify(SEED))
    writeFileSync(seedNormalizedPath(runDir), '{"sentinel":true}')
    await enforceSeedLock({ runDir, objectsToCreate: sourcePath }, 'RUN-1')
    expect(readSidecar()).toBe('{"sentinel":true}')
  })

  it('rebuilds a MISSING sidecar from the locked seed', async () => {
    lock(JSON.stringify(SEED))
    await enforceSeedLock({ runDir, objectsToCreate: sourcePath }, 'RUN-1')
    expect(JSON.parse(readSidecar()).strategy_objects.map(o => o.name)).toEqual(['DSH_A'])
  })

  it('rebuilds a CORRUPT sidecar from the locked seed', async () => {
    // A half-written sidecar is the case that stranded resumes: Stage 2 reads it, and
    // existsSync alone would call it present.
    lock(JSON.stringify(SEED))
    writeFileSync(seedNormalizedPath(runDir), '{ corrupt')
    await enforceSeedLock({ runDir, objectsToCreate: sourcePath }, 'RUN-1')
    expect(JSON.parse(readSidecar()).strategy_objects.map(o => o.name)).toEqual(['DSH_A'])
  })

  it('checks the lock BEFORE the sidecar — a mismatch reports the lock, not a parse error', async () => {
    // Ordering pin. Reversed, a resume with a swapped seed AND a corrupt sidecar
    // would rebuild the sidecar from the OLD seed before rejecting, leaving the run
    // dir mutated by a call that failed.
    lock(JSON.stringify({ dashboards: [{ name: 'DSH_B' }] }))
    writeFileSync(seedNormalizedPath(runDir), '{ corrupt')
    await expect(enforceSeedLock({ runDir, objectsToCreate: sourcePath }, 'RUN-1'))
      .rejects.toThrow(/seed already locked/)
    expect(readSidecar()).toBe('{ corrupt')
  })

  it('tolerates a falsy run id rather than throwing', async () => {
    lock(JSON.stringify(SEED))
    await expect(enforceSeedLock({ runDir, objectsToCreate: sourcePath }, undefined)).resolves.toBeUndefined()
    expect(existsSync(seedNormalizedPath(runDir))).toBe(true)
  })
})
