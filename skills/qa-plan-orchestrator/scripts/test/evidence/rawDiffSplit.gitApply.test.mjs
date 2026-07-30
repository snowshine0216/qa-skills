// Check 3.6b: every `file_boundary` part is independently appliable, and every
// part that is NOT is marked so in the index.
//
// This one uses a real git repo and a real `git diff`, because the claim under
// test is about git's opinion of the bytes, not about ours. A hand-written
// fixture patch would only prove the splitter agrees with the fixture.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildRawDiffIndexRows, splitPatch } from '../../lib/evidence/rawDiffSplit.mjs'

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })

const lines = (label, count) => `${Array.from({ length: count }, (_, i) => `${label} line ${i}`).join('\n')}\n`

let repo
let patch

beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), 'qpo-rawdiff-'))
  git(repo, 'init', '-q')
  git(repo, 'config', 'user.email', 'test@example.com')
  git(repo, 'config', 'user.name', 'Test')
  mkdirSync(join(repo, 'src'), { recursive: true })
  for (const name of ['a', 'b', 'c', 'd']) {
    writeFileSync(join(repo, 'src', `${name}.ts`), lines(name, 60), 'utf8')
  }
  git(repo, 'add', '-A')
  git(repo, 'commit', '-qm', 'base')
  for (const name of ['a', 'b', 'c', 'd']) {
    writeFileSync(join(repo, 'src', `${name}.ts`), lines(`${name}-changed`, 60), 'utf8')
  }
  patch = git(repo, 'diff', '--patch')
  git(repo, 'checkout', '--', '.')
})

afterAll(() => {
  if (repo) rmSync(repo, { recursive: true, force: true })
})

const applyCheck = (text, name) => {
  const patchPath = join(repo, name)
  writeFileSync(patchPath, text, 'utf8')
  git(repo, 'apply', '--check', patchPath)
}

describe('the splitter against real git output', () => {
  it('produces a patch git itself accepts when it does not need to split', () => {
    const parts = splitPatch(patch)
    expect(parts).toHaveLength(1)
    expect(() => applyCheck(parts[0].text, 'whole.patch')).not.toThrow()
  })

  it('cuts a real multi-file diff at file boundaries', () => {
    const parts = splitPatch(patch, { maxBytes: Math.ceil(Buffer.byteLength(patch, 'utf8') / 3) })
    expect(parts.length).toBeGreaterThan(1)
    expect(parts.every((part) => part.split === 'file_boundary')).toBe(true)
  })

  it('leaves every file_boundary part independently appliable — git apply --check passes', () => {
    const parts = splitPatch(patch, { maxBytes: Math.ceil(Buffer.byteLength(patch, 'utf8') / 3) })
    for (const part of parts.filter((entry) => entry.split === 'file_boundary')) {
      expect(part.appliable).toBe(true)
      expect(() => applyCheck(part.text, `part${part.index}.patch`)).not.toThrow()
    }
  })

  it('reassembles byte-exactly from a real diff', () => {
    const parts = splitPatch(patch, { maxBytes: 400 })
    expect(parts.map((part) => part.text).join('')).toBe(patch)
  })

  it('marks a hunk-split part not appliable, and git agrees it is not', () => {
    // ONE file with several SEPARATE hunks — edits far enough apart that git
    // cannot merge them into a single @@ block. That is the only shape for
    // which hunk splitting is ever reached.
    const edited = lines('a', 60)
      .split('\n')
      .map((line, i) => ([2, 25, 50].includes(i) ? `${line} EDITED` : line))
      .join('\n')
    writeFileSync(join(repo, 'src', 'a.ts'), edited, 'utf8')
    const oneFile = git(repo, 'diff', '--patch', '--', 'src/a.ts')
    git(repo, 'checkout', '--', '.')
    expect(oneFile.split('\n@@ ').length - 1).toBeGreaterThan(1)

    const parts = splitPatch(oneFile, { maxBytes: 300 })
    const hunkParts = parts.filter((part) => part.split === 'hunk_boundary')
    expect(hunkParts.length).toBeGreaterThan(0)
    // The LAST hunk part carries no file header, so it cannot apply on its own.
    const tail = hunkParts[hunkParts.length - 1]
    expect(tail.appliable).toBe(false)
    expect(() => applyCheck(tail.text, 'tail.patch')).toThrow()
  })

  it('index rows report appliability truthfully for every part', () => {
    const parts = splitPatch(patch, { maxBytes: Math.ceil(Buffer.byteLength(patch, 'utf8') / 3) })
    const rows = buildRawDiffIndexRows([{
      change: { changeId: 'PR-1', source: 'pull_request', url: 'u', traceabilityRow: 'PR-1' },
      parts,
    }])
    expect(rows).toHaveLength(parts.length)
    for (const row of rows.filter((entry) => entry.appliable)) {
      const text = parts[row.part - 1].text
      expect(() => applyCheck(text, `row${row.part}.patch`)).not.toThrow()
    }
  })
})
