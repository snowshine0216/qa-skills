import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { materializeFinalReportSnapshots } from '../../lib/run-reporting/finalReportSnapshots.mjs'

async function withRunDir(fn) {
  const runDir = mkdtempSync(join(tmpdir(), 'fr-snapshots-'))
  try { return await fn(runDir) } finally { rmSync(runDir, { recursive: true, force: true }) }
}

describe('materializeFinalReportSnapshots', () => {
  it('returns all three paths null for an empty run — every snapshot is best-effort', () => withRunDir(async (runDir) => {
    expect(await materializeFinalReportSnapshots(runDir)).toEqual({
      progressSnapshotPath: null,
      objectsSnapshotPath: null,
      reviewSnapshotPath: null,
    })
  }))

  it('snapshots the progress artifact into derived/ when one exists', () => withRunDir(async (runDir) => {
    writeFileSync(join(runDir, 'test_progress.md'), '# Test Progress — SNAP\n')
    const out = await materializeFinalReportSnapshots(runDir)
    expect(out.progressSnapshotPath).toMatch(/\/derived\/test_progress\.[0-9a-f]{64}\.md$/)
    expect(readdirSync(join(runDir, 'derived'))).toHaveLength(1)
  }))

  it('keeps the other two null when only the progress artifact is present', () => withRunDir(async (runDir) => {
    writeFileSync(join(runDir, 'test_progress.md'), '# Test Progress — SNAP\n')
    const out = await materializeFinalReportSnapshots(runDir)
    expect(out.objectsSnapshotPath).toBeNull()
    expect(out.reviewSnapshotPath).toBeNull()
  }))

  it('snapshots the legacy review_result.md when one exists', () => withRunDir(async (runDir) => {
    writeFileSync(join(runDir, 'test_progress.md'), '# Test Progress — SNAP\n')
    writeFileSync(join(runDir, 'review_result.md'), '# Review\nAPPROVED\n')
    const out = await materializeFinalReportSnapshots(runDir)
    expect(out.reviewSnapshotPath).toMatch(/\/derived\/review_result\.[0-9a-f]{64}\.md$/)
  }))

  it('is idempotent — a second call returns the identical content-addressed paths', () => withRunDir(async (runDir) => {
    writeFileSync(join(runDir, 'test_progress.md'), '# Test Progress — SNAP\n')
    const first = await materializeFinalReportSnapshots(runDir)
    const second = await materializeFinalReportSnapshots(runDir)
    expect(second).toEqual(first)
    expect(readdirSync(join(runDir, 'derived'))).toHaveLength(1)
  }))

  it('does not let one unavailable artifact suppress another that IS available', () => withRunDir(async (runDir) => {
    mkdirSync(join(runDir, 'objects'), { recursive: true })
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ objects: [] }))
    writeFileSync(join(runDir, 'review_result.md'), '# Review\nAPPROVED\n')
    const out = await materializeFinalReportSnapshots(runDir)
    // No progress artifact at all, but the review snapshot still materialized.
    expect(out.progressSnapshotPath).toBeNull()
    expect(out.reviewSnapshotPath).toMatch(/\/derived\/review_result\./)
  }))
})
