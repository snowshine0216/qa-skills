/**
 * Unit tests for object-provisioning/depClassifierSeedAudit.mjs — the seed side of
 * the dependency_classification resume, extracted from
 * dependencyClassificationStage.mjs's runDependencyClassification.
 *
 * The verdict function is pure and needs no mocks. The two I/O functions get a real
 * temp run dir rather than a mocked fs — they are thin enough that mocking the
 * filesystem would only assert that the mock was called.
 *
 * withRunDir is `async` and `await`s the body. With a non-awaited promise the
 * `finally` deletes the temp dir before the body's first `await` resumes, and every
 * existence-dependent branch silently takes the other path.
 */

import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  readNormalizedSeed,
  seedPreservationVerdict,
  writeSeedAuditReport,
} from '../../lib/object-provisioning/depClassifierSeedAudit.mjs'

const SEED_FILE = 'objects_to_create.seed.normalized.json'

async function withRunDir(fn) {
  const runDir = mkdtempSync(join(tmpdir(), 'dep-seed-audit-'))
  try {
    return await fn(runDir)
  } finally {
    rmSync(runDir, { recursive: true, force: true })
  }
}

const seedOf = (entry) => ({ strategy_objects: [entry], standalone_files: [] })
const KEPT = { name: 'SeedReport', object_type: 'report', source: 'seed' }

describe('readNormalizedSeed', () => {
  it('is null when the run had no seed', async () => {
    await withRunDir(async (runDir) => {
      expect(await readNormalizedSeed(runDir)).toBeNull()
    })
  })

  it('returns the parsed seed when the file is present', async () => {
    await withRunDir(async (runDir) => {
      writeFileSync(join(runDir, SEED_FILE), JSON.stringify(seedOf(KEPT)))
      expect(await readNormalizedSeed(runDir)).toEqual(seedOf(KEPT))
    })
  })

  it('propagates a SyntaxError for a corrupt-but-present seed rather than reporting no seed', async () => {
    await withRunDir(async (runDir) => {
      writeFileSync(join(runDir, SEED_FILE), '{ not json')
      await expect(readNormalizedSeed(runDir)).rejects.toThrow(SyntaxError)
    })
  })
})

describe('seedPreservationVerdict', () => {
  it('treats a run with no seed as vacuously preserved', () => {
    expect(seedPreservationVerdict(null, { strategy_objects: [], standalone_files: [] }))
      .toEqual({ preserved: true, message: null })
  })

  it('is preserved when every seed entry survived unchanged', () => {
    expect(seedPreservationVerdict(seedOf(KEPT), seedOf(KEPT)))
      .toEqual({ preserved: true, message: null })
  })

  it('turns the assertion throw into a verdict carrying its message', () => {
    const verdict = seedPreservationVerdict(seedOf(KEPT), { strategy_objects: [], standalone_files: [] })
    expect(verdict.preserved).toBe(false)
    expect(verdict.message).toContain("'SeedReport' dropped from strategy_objects")
  })

  it('reports a reclassified entry as not preserved', () => {
    const verdict = seedPreservationVerdict(seedOf(KEPT), {
      strategy_objects: [], standalone_files: [{ ...KEPT }],
    })
    expect(verdict.preserved).toBe(false)
    expect(verdict.message).toContain('reclassified')
  })

  it('does not throw — the caller branches on a value, never on a catch', () => {
    expect(() => seedPreservationVerdict(seedOf(KEPT), {})).not.toThrow()
  })
})

describe('writeSeedAuditReport', () => {
  it('writes nothing and reports false when the run had no seed', async () => {
    await withRunDir(async (runDir) => {
      expect(await writeSeedAuditReport(runDir, null, seedOf(KEPT), 'BCIN-1')).toBe(false)
      expect(existsSync(join(runDir, 'objects_audit_report.md'))).toBe(false)
    })
  })

  it('writes the sidecar for a seeded run and stamps the issue key', async () => {
    await withRunDir(async (runDir) => {
      expect(await writeSeedAuditReport(runDir, seedOf(KEPT), seedOf(KEPT), 'BCIN-1')).toBe(true)
      const report = readFileSync(join(runDir, 'objects_audit_report.md'), 'utf8')
      expect(report).toContain('Stage 2 Audit Report — BCIN-1')
    })
  })
})
