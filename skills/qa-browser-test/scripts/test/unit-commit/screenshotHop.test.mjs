import { afterEach, describe, expect, it } from 'vitest'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  clearStagedScreenshots,
  copyStagedScreenshots,
  screenshotHopPaths,
} from '../../lib/unit-commit/screenshotHop.mjs'

const roots = []

function temporaryRoot() {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'screenshot-hop-'))
  roots.push(root)
  return root
}

function write(path, contents = path) {
  writeFileSync(path, contents)
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('screenshotHopPaths', () => {
  it.each([
    ['scenario', 'scenarios'],
    ['object', 'objects'],
  ])('routes a %s through its explicit session owner into canonical storage', (kind, collection) => {
    const root = temporaryRoot()
    const input = Object.freeze({
      sessionOwnerDir: join(root, 'owner'),
      runDir: join(root, 'run'),
      kind,
      unitId: 'scenario-02--Library-Report--viewing',
    })

    const paths = screenshotHopPaths(input)

    expect(paths).toEqual({
      writeDir: join(input.sessionOwnerDir, '.playwright-cli', input.unitId),
      canonicalDir: join(input.runDir, collection, input.unitId, 'screenshots'),
      citationPrefix: `${collection}/${input.unitId}/screenshots`,
    })
    expect(Object.isFrozen(paths)).toBe(true)
    expect(input).toEqual({
      sessionOwnerDir: join(root, 'owner'),
      runDir: join(root, 'run'),
      kind,
      unitId: 'scenario-02--Library-Report--viewing',
    })
  })

  it.each(['objects', 'SCENARIO', '', null])('rejects unsupported kind %j', (kind) => {
    expect(() => screenshotHopPaths({
      sessionOwnerDir: '/owner', runDir: '/run', kind, unitId: 'scenario-01',
    })).toThrow(/kind/)
  })

  it.each(['', '.', '..', '../scenario-01', 'scenario/01', 'scenario\\01'])
    ('rejects unsafe unit id %j', (unitId) => {
      expect(() => screenshotHopPaths({
        sessionOwnerDir: '/owner', runDir: '/run', kind: 'scenario', unitId,
      })).toThrow(/unitId/)
    })

  it('retains a filesystem-safe v3 unit id containing a colon', () => {
    const paths = screenshotHopPaths({
      sessionOwnerDir: '/owner',
      runDir: '/run',
      kind: 'scenario',
      unitId: 'scenario-02--Library:Report--viewing',
    })

    expect(paths.writeDir).toBe('/owner/.playwright-cli/scenario-02--Library:Report--viewing')
  })

  it.each([
    ['sessionOwnerDir', ''],
    ['sessionOwnerDir', null],
    ['sessionOwnerDir', '.'],
    ['sessionOwnerDir', 'owner'],
    ['sessionOwnerDir', '../owner'],
    ['sessionOwnerDir', '/owner/../outside'],
    ['sessionOwnerDir', '/'],
    ['runDir', ''],
    ['runDir', null],
    ['runDir', '.'],
    ['runDir', 'run'],
    ['runDir', '../run'],
    ['runDir', '/run/../outside'],
    ['runDir', '/'],
  ])('rejects unsafe %s value %j', (field, value) => {
    expect(() => screenshotHopPaths({
      sessionOwnerDir: field === 'sessionOwnerDir' ? value : '/owner',
      runDir: field === 'runDir' ? value : '/run',
      kind: 'scenario',
      unitId: 'scenario-01',
    })).toThrow(new RegExp(field))
  })
})

describe('copyStagedScreenshots', () => {
  it('copies valid files in deterministic order without renumbering or admitting stale files', async () => {
    const root = temporaryRoot()
    const writeDir = join(root, 'write')
    const canonicalDir = join(root, 'canonical')
    mkdirSync(writeDir, { recursive: true })
    mkdirSync(canonicalDir, { recursive: true })
    write(join(writeDir, '010-third-shot.png'), 'third')
    write(join(writeDir, '001-first-shot.png'), 'fresh-first')
    write(join(writeDir, '002-second.png'), 'second')
    write(join(canonicalDir, '001-first-shot.png'), 'old-first')
    write(join(canonicalDir, '999-stale.png'), 'stale')

    const input = Object.freeze({ writeDir, canonicalDir })
    const result = await copyStagedScreenshots(input)

    expect(result).toEqual({
      copied: 3,
      basenames: ['001-first-shot.png', '002-second.png', '010-third-shot.png'],
    })
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.basenames)).toBe(true)
    expect(readFileSync(join(canonicalDir, '001-first-shot.png'), 'utf8')).toBe('fresh-first')
    expect(readFileSync(join(canonicalDir, '999-stale.png'), 'utf8')).toBe('stale')
    expect(readdirSync(canonicalDir).sort()).toEqual([
      '001-first-shot.png', '002-second.png', '010-third-shot.png', '999-stale.png',
    ])
    expect(input).toEqual({ writeDir, canonicalDir })
  })

  it('excludes invalid, non-PNG, case-variant, and subdirectory entries', async () => {
    const root = temporaryRoot()
    const writeDir = join(root, 'write')
    const canonicalDir = join(root, 'canonical')
    mkdirSync(writeDir, { recursive: true })
    for (const name of [
      '1-short.png',
      '000-Camel.png',
      '001-valid.PNG',
      '002_under_score.png',
      '003-trailing-.png',
      '004--double.png',
      '005-valid.jpg',
      'notes.txt',
    ]) write(join(writeDir, name))
    mkdirSync(join(writeDir, '006-nested.png'))
    write(join(writeDir, '007-valid-kebab.png'), 'valid')
    write(join(root, 'linked-source.png'), 'linked')
    symlinkSync(join(root, 'linked-source.png'), join(writeDir, '008-linked.png'))

    const result = await copyStagedScreenshots({ writeDir, canonicalDir })

    expect(result).toEqual({ copied: 1, basenames: ['007-valid-kebab.png'] })
    expect(readdirSync(canonicalDir)).toEqual(['007-valid-kebab.png'])
  })

  it('rejects a symlinked canonical directory without copying outside canonical storage', async () => {
    const root = temporaryRoot()
    const writeDir = join(root, 'write')
    const canonicalDir = join(root, 'canonical')
    const outsideDir = join(root, 'outside')
    mkdirSync(writeDir)
    mkdirSync(outsideDir)
    write(join(writeDir, '001-valid.png'), 'valid')
    symlinkSync(outsideDir, canonicalDir, 'dir')

    await expect(copyStagedScreenshots({ writeDir, canonicalDir }))
      .rejects.toThrow(/canonicalDir.*symbolic link/i)

    expect(readdirSync(outsideDir)).toEqual([])
  })

  it('rejects a symlinked write directory before creating canonical storage', async () => {
    const root = temporaryRoot()
    const targetDir = join(root, 'target')
    const writeDir = join(root, 'write')
    const canonicalDir = join(root, 'canonical')
    mkdirSync(targetDir)
    write(join(targetDir, '001-outside.png'), 'outside')
    symlinkSync(targetDir, writeDir, 'dir')

    await expect(copyStagedScreenshots({ writeDir, canonicalDir }))
      .rejects.toThrow(/writeDir.*symbolic link/i)

    expect(existsSync(canonicalDir)).toBe(false)
  })

  it('rejects an intermediate write-directory symlink without copying its target file', async () => {
    const root = temporaryRoot()
    const outsideDir = join(root, 'outside')
    const linkedParent = join(root, 'linked-parent')
    const writeDir = join(linkedParent, 'write')
    const canonicalDir = join(root, 'canonical')
    mkdirSync(join(outsideDir, 'write'), { recursive: true })
    write(join(outsideDir, 'write', '001-outside.png'), 'outside')
    symlinkSync(outsideDir, linkedParent, 'dir')

    await expect(copyStagedScreenshots({ writeDir, canonicalDir }))
      .rejects.toThrow(/writeDir.*symbolic link/i)

    expect(existsSync(join(canonicalDir, '001-outside.png'))).toBe(false)
  })

  it('rejects an intermediate canonical-directory symlink before recursive creation', async () => {
    const root = temporaryRoot()
    const writeDir = join(root, 'write')
    const outsideDir = join(root, 'outside')
    const linkedParent = join(root, 'linked-parent')
    const canonicalDir = join(linkedParent, 'missing', 'screenshots')
    mkdirSync(writeDir)
    mkdirSync(outsideDir)
    write(join(writeDir, '001-valid.png'), 'valid')
    symlinkSync(outsideDir, linkedParent, 'dir')

    await expect(copyStagedScreenshots({ writeDir, canonicalDir }))
      .rejects.toThrow(/canonicalDir.*symbolic link/i)

    expect(existsSync(join(outsideDir, 'missing'))).toBe(false)
  })

  it('rejects an intermediate canonical-directory symlink before copying', async () => {
    const root = temporaryRoot()
    const writeDir = join(root, 'write')
    const outsideDir = join(root, 'outside')
    const linkedParent = join(root, 'linked-parent')
    const canonicalDir = join(linkedParent, 'screenshots')
    mkdirSync(writeDir)
    mkdirSync(join(outsideDir, 'screenshots'), { recursive: true })
    write(join(writeDir, '001-valid.png'), 'valid')
    symlinkSync(outsideDir, linkedParent, 'dir')

    await expect(copyStagedScreenshots({ writeDir, canonicalDir }))
      .rejects.toThrow(/canonicalDir.*symbolic link/i)

    expect(readdirSync(join(outsideDir, 'screenshots'))).toEqual([])
  })

  it('rejects an existing destination symlink without overwriting its outside target', async () => {
    const root = temporaryRoot()
    const writeDir = join(root, 'write')
    const canonicalDir = join(root, 'canonical')
    const outsideFile = join(root, 'outside.png')
    mkdirSync(writeDir)
    mkdirSync(canonicalDir)
    write(join(writeDir, '001-valid.png'), 'valid')
    write(outsideFile, 'outside')
    symlinkSync(outsideFile, join(canonicalDir, '001-valid.png'))

    await expect(copyStagedScreenshots({ writeDir, canonicalDir }))
      .rejects.toThrow(/destination.*symbolic link/i)

    expect(readFileSync(outsideFile, 'utf8')).toBe('outside')
  })

  it('returns an immutable empty receipt without creating canonical storage when staging is empty', async () => {
    const root = temporaryRoot()
    const writeDir = join(root, 'write')
    const canonicalDir = join(root, 'canonical')
    mkdirSync(writeDir, { recursive: true })

    const result = await copyStagedScreenshots({ writeDir, canonicalDir })

    expect(result).toEqual({ copied: 0, basenames: [] })
    expect(existsSync(canonicalDir)).toBe(false)
    expect(Object.isFrozen(result.basenames)).toBe(true)
  })

  it('treats an absent legacy staging directory as an immutable empty receipt', async () => {
    const root = temporaryRoot()
    const writeDir = join(root, 'missing-write')
    const canonicalDir = join(root, 'canonical')

    const result = await copyStagedScreenshots({ writeDir, canonicalDir })

    expect(result).toEqual({ copied: 0, basenames: [] })
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.basenames)).toBe(true)
    expect(existsSync(canonicalDir)).toBe(false)
  })

  it('propagates copy failures', async () => {
    const root = temporaryRoot()
    const writeDir = join(root, 'write')
    const canonicalDir = join(root, 'canonical')
    mkdirSync(writeDir, { recursive: true })
    mkdirSync(join(canonicalDir, '001-valid.png'), { recursive: true })
    write(join(writeDir, '001-valid.png'), 'valid')

    await expect(copyStagedScreenshots({ writeDir, canonicalDir })).rejects.toThrow()
  })
})

describe('clearStagedScreenshots', () => {
  it('removes only strict staged screenshot files and returns an immutable receipt', async () => {
    const root = temporaryRoot()
    const writeDir = join(root, 'write')
    mkdirSync(writeDir, { recursive: true })
    write(join(writeDir, '001-first-shot.png'), 'first')
    write(join(writeDir, '010-last.png'), 'last')
    write(join(writeDir, '1-short.png'), 'short')
    write(join(writeDir, '002-case.PNG'), 'case')
    write(join(writeDir, '003-not-png.jpg'), 'jpg')
    write(join(writeDir, 'notes.txt'), 'notes')
    mkdirSync(join(writeDir, '004-nested.png'))
    write(join(writeDir, '004-nested.png', 'kept.txt'), 'kept')

    const input = Object.freeze({ writeDir })
    const result = await clearStagedScreenshots(input)

    expect(result).toEqual({
      removed: 2,
      basenames: ['001-first-shot.png', '010-last.png'],
    })
    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.basenames)).toBe(true)
    expect(readdirSync(writeDir).sort()).toEqual([
      '002-case.PNG', '003-not-png.jpg', '004-nested.png', '1-short.png', 'notes.txt',
    ])
    expect(readFileSync(join(writeDir, '004-nested.png', 'kept.txt'), 'utf8')).toBe('kept')
    expect(input).toEqual({ writeDir })
  })

  it('rejects a symlinked write directory without deleting from its target', async () => {
    const root = temporaryRoot()
    const targetDir = join(root, 'target')
    const writeDir = join(root, 'write')
    mkdirSync(targetDir)
    write(join(targetDir, '001-outside.png'), 'outside')
    symlinkSync(targetDir, writeDir, 'dir')

    await expect(clearStagedScreenshots({ writeDir })).rejects.toThrow(/writeDir.*symbolic link/i)

    expect(readFileSync(join(targetDir, '001-outside.png'), 'utf8')).toBe('outside')
  })

  it('rejects an intermediate write-directory symlink without deleting from its target', async () => {
    const root = temporaryRoot()
    const outsideDir = join(root, 'outside')
    const linkedParent = join(root, 'linked-parent')
    const writeDir = join(linkedParent, 'write')
    mkdirSync(join(outsideDir, 'write'), { recursive: true })
    write(join(outsideDir, 'write', '001-outside.png'), 'outside')
    symlinkSync(outsideDir, linkedParent, 'dir')

    await expect(clearStagedScreenshots({ writeDir }))
      .rejects.toThrow(/writeDir.*symbolic link/i)

    expect(readFileSync(join(outsideDir, 'write', '001-outside.png'), 'utf8')).toBe('outside')
  })
})
