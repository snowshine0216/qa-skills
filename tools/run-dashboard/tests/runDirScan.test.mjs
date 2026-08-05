// The filesystem walk behind the artifact panel.
//
// Real temp directories throughout: the interesting cases are an unreadable
// subdirectory, a dangling symlink and a directory tree deeper than the cap,
// and a mocked fs would be asserting my own idea of those rather than what node
// actually does.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { scanRunDir, MAX_DEPTH } from '../runDirScan.mjs'

let root

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'run-dir-scan-'))
  writeFileSync(join(root, 'task.json'), '{}', 'utf8')
  writeFileSync(join(root, 'trace.jsonl'), 'x\n', 'utf8')
  writeFileSync(join(root, '.orch-phase1-manifest.json'), '{}', 'utf8')
  mkdirSync(join(root, 'context'))
  writeFileSync(join(root, 'context', 'jira_issue_BCIN-8194.md'), 'body', 'utf8')
  mkdirSync(join(root, 'drafts'))
  writeFileSync(join(root, 'drafts', 'qa_plan_phase4a_r1.md'), 'draft', 'utf8')
})

afterAll(() => rmSync(root, { recursive: true, force: true }))

describe('scanRunDir', () => {
  it('finds every file at every level, not just the top', () => {
    const { files } = scanRunDir(root)
    expect(files.map((file) => file.rel_path)).toEqual([
      '.orch-phase1-manifest.json',
      'context/jira_issue_BCIN-8194.md',
      'drafts/qa_plan_phase4a_r1.md',
      'task.json',
      'trace.jsonl',
    ])
  })

  // The dotfiles are the point: the pilot's twelve spawn manifests are all
  // `.orch-*`, and a walk that skipped them would miss the agent prompts a
  // reader most wants.
  it('includes dotfiles rather than treating them as hidden', () => {
    const { files } = scanRunDir(root)
    expect(files.some((file) => file.rel_path === '.orch-phase1-manifest.json')).toBe(true)
  })

  it('carries the absolute path too, so a caller can match the trace without joining paths', () => {
    const { files } = scanRunDir(root)
    const task = files.find((file) => file.rel_path === 'task.json')
    expect(task.path).toBe(join(root, 'task.json'))
  })

  it('reports size and an ISO mtime for each file', () => {
    const { files } = scanRunDir(root)
    const task = files.find((file) => file.rel_path === 'task.json')
    expect(task.bytes).toBe(2)
    expect(task.mtime).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/)
  })

  it('uses forward slashes in rel_path so it reads the same as the trace does', () => {
    const { files } = scanRunDir(root)
    expect(files.every((file) => !file.rel_path.includes('\\'))).toBe(true)
  })

  it('sorts deterministically, so two loads of one run render identically', () => {
    expect(scanRunDir(root).files).toEqual(scanRunDir(root).files)
  })

  it('attaches ownership supplied by the caller without learning a skill contract', () => {
    const resolveOwnership = ({ rel_path: relPath }) => relPath === 'trace.jsonl'
      ? { owner: null, role: 'run_system', source: 'producer_contract' }
      : null
    const { files } = scanRunDir(root, { resolveOwnership })

    expect(files.find((file) => file.rel_path === 'trace.jsonl').ownership).toEqual({
      owner: null,
      role: 'run_system',
      source: 'producer_contract',
    })
    expect(files.find((file) => file.rel_path === 'task.json')).not.toHaveProperty('ownership')
  })

  it('keeps walking when a caller ownership resolver fails for one file', () => {
    const { files, errors } = scanRunDir(root, {
      resolveOwnership: ({ rel_path: relPath }) => {
        if (relPath === 'task.json') throw new Error('bad metadata')
        return null
      },
    })

    expect(files.map((file) => file.rel_path)).toContain('task.json')
    expect(errors).toContainEqual(expect.objectContaining({ code: 'OWNERSHIP_RESOLUTION_FAILED' }))
  })

  it('records a useful message when an ownership resolver throws a primitive', () => {
    const { errors } = scanRunDir(root, { resolveOwnership: () => { throw 'bad metadata' } })
    expect(errors[0]).toMatchObject({ code: 'OWNERSHIP_RESOLUTION_FAILED', message: 'bad metadata' })
  })

  it('answers an empty listing for a directory that does not exist, with the errno', () => {
    const { files, errors } = scanRunDir(join(root, 'nope'))
    expect(files).toEqual([])
    expect(errors[0].code).toBe('ENOENT')
  })
})

// "There are 26 files here" and "there are 26 files I could see" are different
// claims, and only one of them is safe to render as a total.
describe('scanRunDir — blindness is reported, never swallowed', () => {
  let blind

  beforeAll(() => {
    blind = mkdtempSync(join(tmpdir(), 'run-dir-scan-blind-'))
    writeFileSync(join(blind, 'visible.md'), 'x', 'utf8')
    mkdirSync(join(blind, 'locked'))
    writeFileSync(join(blind, 'locked', 'hidden.md'), 'x', 'utf8')
    chmodSync(join(blind, 'locked'), 0o000)
  })

  afterAll(() => {
    chmodSync(join(blind, 'locked'), 0o755)
    rmSync(blind, { recursive: true, force: true })
  })

  it('records the directory it could not read instead of silently listing less', () => {
    const { files, errors } = scanRunDir(blind)
    expect(files.map((file) => file.rel_path)).toEqual(['visible.md'])
    expect(errors).toHaveLength(1)
    expect(errors[0].dir).toBe(join(blind, 'locked'))
    expect(errors[0].code).toBe('EACCES')
  })

  it('skips a dangling symlink with its errno rather than throwing out of the walk', () => {
    const dir = mkdtempSync(join(tmpdir(), 'run-dir-scan-dangling-'))
    writeFileSync(join(dir, 'real.md'), 'x', 'utf8')
    symlinkSync(join(dir, 'gone.md'), join(dir, 'dangling.md'))

    const { files, errors } = scanRunDir(dir)
    expect(files.map((file) => file.rel_path)).toEqual(['real.md'])
    expect(errors.some((error) => error.code === 'ENOENT')).toBe(true)
    rmSync(dir, { recursive: true, force: true })
  })
})

describe('scanRunDir — caps say so', () => {
  it('stops at the entry cap and SAYS the listing is incomplete', () => {
    const dir = mkdtempSync(join(tmpdir(), 'run-dir-scan-many-'))
    for (let index = 0; index < 12; index += 1) writeFileSync(join(dir, `f${index}.md`), 'x', 'utf8')

    // The cap must bite INSIDE one directory, not merely between directories:
    // twelve files in a single directory is the shape that would otherwise be
    // walked to completion and reported as whole.
    const { files, truncated } = scanRunDir(dir, { maxEntries: 5 })
    expect(files).toHaveLength(5)
    expect(truncated).toMatch(/INCOMPLETE/)
    rmSync(dir, { recursive: true, force: true })
  })

  it('records a directory left unwalked at the depth cap rather than dropping it silently', () => {
    const dir = mkdtempSync(join(tmpdir(), 'run-dir-scan-deep-'))
    let cursor = dir
    for (let depth = 0; depth <= MAX_DEPTH + 1; depth += 1) {
      cursor = join(cursor, `level${depth}`)
      mkdirSync(cursor)
    }
    writeFileSync(join(cursor, 'deep.md'), 'x', 'utf8')

    const { files, errors } = scanRunDir(dir)
    expect(files).toEqual([])
    expect(errors.some((error) => error.code === 'MAX_DEPTH')).toBe(true)
    rmSync(dir, { recursive: true, force: true })
  })

  // A cycle grows the path without growing the call stack, which is why the
  // depth cap is a property of the queued entry rather than of recursion.
  it('terminates on a symlink cycle', () => {
    const dir = mkdtempSync(join(tmpdir(), 'run-dir-scan-cycle-'))
    mkdirSync(join(dir, 'a'))
    writeFileSync(join(dir, 'a', 'file.md'), 'x', 'utf8')
    symlinkSync(dir, join(dir, 'a', 'loop'))

    const { files } = scanRunDir(dir)
    expect(files.some((file) => file.rel_path === 'a/file.md')).toBe(true)
  })
})
