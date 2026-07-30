// Check 3.6b: every `file_boundary` part is independently appliable, and every
// part that is NOT is marked so in the index.
//
// This one uses a real git repo and a real `git diff`, because the claim under
// test is about git's opinion of the bytes, not about ours. A hand-written
// fixture patch would only prove the splitter agrees with the fixture.
//
// Every loop around a git call is a COUNTED loop over a literal, and every part
// count is pinned by an assertion first. `lib/spawnBudget` cannot resolve the
// trip count of `for (const part of parts.filter(...))`, and an unresolvable
// count is a finding there rather than a pass — rightly, since these are
// `execFileSync` children that block the worker thread.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { buildRawDiffIndexRows, splitPatch } from '../../lib/evidence/rawDiffSplit.mjs'

// `git` is the measured small-binary class: 908ms idle / 1355 at 6x load, so the
// 4000ms shared bound is ~3x the worst observation. execFileSync BLOCKS the
// worker thread and vitest's testTimeout is a timer on that same thread, so
// without a bound a wedged `git` has no ceiling at all.
const git = (cwd, ...args) => execFileSync('git', args, {
  cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: SMALL_BINARY_TIMEOUT_MS,
})

// beforeAll runs 7 git children at 4000ms each; the hook budget has to clear
// that sum with headroom or the hook fails under load regardless of correctness.
const SETUP_BUDGET_MS = 40000

const FILES = ['a', 'b', 'c', 'd']
// Four files, each ~1.9 KB of diff. At a 2000-byte limit no two fit in one part
// and no single file needs splitting, so the cut is exactly one file per part.
const PART_LIMIT_BYTES = 2000
const PART_COUNT = 4

const lines = (label, count) => `${Array.from({ length: count }, (_, i) => `${label} line ${i}`).join('\n')}\n`

let repo
let patch

beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), 'qpo-rawdiff-'))
  git(repo, 'init', '-q')
  git(repo, 'config', 'user.email', 'test@example.com')
  git(repo, 'config', 'user.name', 'Test')
  mkdirSync(join(repo, 'src'), { recursive: true })
  for (const name of FILES) writeFileSync(join(repo, 'src', `${name}.ts`), lines(name, 60), 'utf8')
  git(repo, 'add', '-A')
  git(repo, 'commit', '-qm', 'base')
  for (const name of FILES) writeFileSync(join(repo, 'src', `${name}.ts`), lines(`${name}-changed`, 60), 'utf8')
  patch = git(repo, 'diff', '--patch')
  git(repo, 'checkout', '--', '.')
}, SETUP_BUDGET_MS)

afterAll(() => {
  if (repo) rmSync(repo, { recursive: true, force: true })
})

const applyCheck = (text, name) => {
  const patchPath = join(repo, name)
  writeFileSync(patchPath, text, 'utf8')
  git(repo, 'apply', '--check', patchPath)
}

const fileParts = () => splitPatch(patch, { maxBytes: PART_LIMIT_BYTES })

describe('the splitter against real git output', () => {
  it('produces a patch git itself accepts when it does not need to split', () => {
    const parts = splitPatch(patch)
    expect(parts).toHaveLength(1)
    expect(() => applyCheck(parts[0].text, 'whole.patch')).not.toThrow()
  })

  it('cuts a real multi-file diff at file boundaries, one file per part', () => {
    const parts = fileParts()
    expect(parts).toHaveLength(PART_COUNT)
    expect(parts.every((part) => part.split === 'file_boundary')).toBe(true)
    expect(parts.every((part) => part.appliable)).toBe(true)
  })

  it('leaves every file_boundary part independently appliable — git apply --check passes', () => {
    const parts = fileParts()
    expect(parts).toHaveLength(PART_COUNT)
    for (let i = 0; i < PART_COUNT; i += 1) {
      expect(parts[i].split).toBe('file_boundary')
      expect(() => applyCheck(parts[i].text, `part${i + 1}.patch`)).not.toThrow()
    }
  })

  it('reassembles byte-exactly from a real diff', () => {
    expect(fileParts().map((part) => part.text).join('')).toBe(patch)
    expect(splitPatch(patch, { maxBytes: 400 }).map((part) => part.text).join('')).toBe(patch)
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
    expect(parts.map((part) => part.text).join('')).toBe(oneFile)

    // The LAST hunk part carries no file header, so it cannot apply on its own —
    // exactly what the index tells the reader by marking it appliable: false.
    const tail = hunkParts[hunkParts.length - 1]
    expect(tail.appliable).toBe(false)
    expect(() => applyCheck(tail.text, 'tail.patch')).toThrow()
  })

  it('index rows report appliability truthfully for every part', () => {
    const parts = fileParts()
    const rows = buildRawDiffIndexRows([{
      change: { changeId: 'PR-1', source: 'pull_request', url: 'u', traceabilityRow: 'PR-1' },
      parts,
    }])
    expect(rows).toHaveLength(PART_COUNT)
    for (let i = 0; i < PART_COUNT; i += 1) {
      expect(rows[i]).toMatchObject({ appliable: true, oversize: false, part: i + 1, parts: PART_COUNT })
      expect(() => applyCheck(parts[i].text, `row${i + 1}.patch`)).not.toThrow()
    }
  })
})
