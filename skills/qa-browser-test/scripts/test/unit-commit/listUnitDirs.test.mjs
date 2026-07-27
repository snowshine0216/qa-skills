// A run's scenarios/ directory is scanned in four places, each of which treats every
// entry as a unit container and opens <entry>/result.json. readJson only swallows ENOENT,
// so a stray FILE sitting in scenarios/ raises ENOTDIR and takes the whole stage down.
//
// This is not hypothetical and not test-only: macOS drops a .DS_Store into any folder
// Finder visits, and BCIN-8194's run directory has four of them. `.DS_Store` is already
// gitignored — which is irrelevant here, because these scans read the FILESYSTEM, not git.
// The durable fix is to enumerate directories, not names.

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { listUnitDirNames } from '../../lib/unit-commit/unitContainer.mjs'

let runDir
beforeEach(() => {
  runDir = mkdtempSync(join(tmpdir(), 'listunits-'))
  mkdirSync(join(runDir, 'scenarios'), { recursive: true })
})
afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

const seedUnit = (id) => mkdirSync(join(runDir, 'scenarios', id), { recursive: true })
const seedStrayFile = (name) => writeFileSync(join(runDir, 'scenarios', name), 'stray', 'utf8')

describe('listUnitDirNames', () => {
  it('returns real unit directories', async () => {
    seedUnit('campaign_00000001:master')
    seedUnit('campaign_00000002:master')
    expect((await listUnitDirNames(runDir)).sort())
      .toEqual(['campaign_00000001:master', 'campaign_00000002:master'])
  })

  it('skips a stray .DS_Store file — the real BCIN-8194 breakage', async () => {
    seedUnit('campaign_00000001:master')
    seedStrayFile('.DS_Store')
    expect(await listUnitDirNames(runDir)).toEqual(['campaign_00000001:master'])
  })

  it('skips any stray file, not just .DS_Store (Thumbs.db, editor swap files, notes)', async () => {
    seedUnit('campaign_00000001:master')
    for (const n of ['Thumbs.db', '.gitkeep', 'notes.txt', '.scratch.swp']) seedStrayFile(n)
    expect(await listUnitDirNames(runDir)).toEqual(['campaign_00000001:master'])
  })

  it('returns [] when scenarios/ does not exist — an un-executed run is not an error', async () => {
    rmSync(join(runDir, 'scenarios'), { recursive: true, force: true })
    expect(await listUnitDirNames(runDir)).toEqual([])
  })

  it('returns [] for an empty scenarios/', async () => {
    expect(await listUnitDirNames(runDir)).toEqual([])
  })

  it('skips a symlink that points at a FILE, and keeps one that points at a directory', async () => {
    seedUnit('campaign_00000001:master')
    seedStrayFile('target.txt')
    mkdirSync(join(runDir, 'real-target'), { recursive: true })
    symlinkSync(join(runDir, 'scenarios', 'target.txt'), join(runDir, 'scenarios', 'link-to-file'))
    symlinkSync(join(runDir, 'real-target'), join(runDir, 'scenarios', 'link-to-dir'))
    const names = await listUnitDirNames(runDir)
    expect(names).toContain('campaign_00000001:master')
    expect(names).toContain('link-to-dir')
    expect(names).not.toContain('link-to-file')
    expect(names).not.toContain('target.txt')
  })
})
