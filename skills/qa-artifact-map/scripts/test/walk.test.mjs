// skills/qa-artifact-map/scripts/test/walk.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { walkOutputFolder } from '../lib/walk.mjs'

let dir

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'qa-artifact-map-walk-'))
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('walkOutputFolder', () => {
  it('excludes .DS_Store, Excel lock files, prior self-output xlsx, and the run-state sidecar; returns only ordinary files sorted by relPath', async () => {
    writeFileSync(join(dir, '.DS_Store'), 'noise')
    writeFileSync(join(dir, '~$foo.xlsx'), 'lock')
    writeFileSync(join(dir, 'artifact_map_BCIN-8194.xlsx'), 'prior output')
    writeFileSync(join(dir, '.qa-artifact-map-run.json'), '{}')
    writeFileSync(join(dir, 'zebra.md'), 'z')
    writeFileSync(join(dir, 'alpha.md'), 'a')
    mkdirSync(join(dir, 'sub'))
    writeFileSync(join(dir, 'sub', 'beta.md'), 'b')

    const rows = await walkOutputFolder(dir)

    expect(rows.map((r) => r.relPath)).toEqual(['alpha.md', 'sub/beta.md', 'zebra.md'])
  })

  it('returns {relPath, absPath, size, mtimeIso} for each ordinary file', async () => {
    writeFileSync(join(dir, 'only.md'), 'hello world')

    const rows = await walkOutputFolder(dir)

    expect(rows).toHaveLength(1)
    const [row] = rows
    expect(row.relPath).toBe('only.md')
    expect(row.absPath).toBe(join(dir, 'only.md'))
    expect(row.size).toBe(11)
    expect(typeof row.mtimeIso).toBe('string')
    expect(new Date(row.mtimeIso).toISOString()).toBe(row.mtimeIso)
  })

  it('excludes .DS_Store and Excel lock files at any depth, not just the root', async () => {
    mkdirSync(join(dir, 'nested'))
    writeFileSync(join(dir, 'nested', '.DS_Store'), 'noise')
    writeFileSync(join(dir, 'nested', '~$bar.xlsx'), 'lock')
    writeFileSync(join(dir, 'nested', 'keep.md'), 'k')

    const rows = await walkOutputFolder(dir)

    expect(rows.map((r) => r.relPath)).toEqual(['nested/keep.md'])
  })

  it('does not self-exclude an artifact_map_*.xlsx that is nested (only the root copy is self-output)', async () => {
    mkdirSync(join(dir, 'nested'))
    writeFileSync(join(dir, 'nested', 'artifact_map_BCIN-1234.xlsx'), 'not self output')

    const rows = await walkOutputFolder(dir)

    expect(rows.map((r) => r.relPath)).toEqual(['nested/artifact_map_BCIN-1234.xlsx'])
  })

  it('returns an empty array for a folder containing only excluded files', async () => {
    writeFileSync(join(dir, '.DS_Store'), 'noise')
    writeFileSync(join(dir, '.qa-artifact-map-run.json'), '{}')

    const rows = await walkOutputFolder(dir)

    expect(rows).toEqual([])
  })

  it('excludes the narrative sidecar (.qa-artifact-map-narrative.json) alongside the run-state sidecar', async () => {
    writeFileSync(join(dir, '.qa-artifact-map-run.json'), '{}')
    writeFileSync(join(dir, '.qa-artifact-map-narrative.json'), '{}')
    writeFileSync(join(dir, 'keep.md'), 'k')

    const rows = await walkOutputFolder(dir)

    expect(rows.map((r) => r.relPath)).toEqual(['keep.md'])
  })

  it('excludes in-flight atomic temp files for every self-generated root artifact', async () => {
    writeFileSync(join(dir, 'artifact_map_KEY-1.xlsx.123.abc.tmp'), 'partial')
    writeFileSync(join(dir, '.qa-artifact-map-run.json.123.abc.tmp'), 'partial')
    writeFileSync(join(dir, '.qa-artifact-map-narrative.json.123.abc.tmp'), 'partial')
    writeFileSync(join(dir, 'keep.md'), 'k')
    expect((await walkOutputFolder(dir)).map((row) => row.relPath)).toEqual(['keep.md'])
  })

  it('rejects control characters in artifact paths', async () => {
    writeFileSync(join(dir, 'unsafe\nname.md'), 'bad')
    await expect(walkOutputFolder(dir)).rejects.toThrow(/control character/)
  })
})
