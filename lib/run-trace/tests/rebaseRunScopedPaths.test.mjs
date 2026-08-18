// Pure rebasing of run-scoped paths after a run directory is copied.
//
// Trace `io.path` values still name the clone they were written in. The disk
// scan names the directory the dashboard opened. Exact-path merge then reports
// every copied file as missing. This module rewrites only in memory; the
// oracle files on disk stay byte-identical.
import { describe, it, expect } from 'vitest'
import { join } from 'node:path'
import { rebaseRunScopedPath, rebaseRunScopedTree } from '../rebaseRunScopedPaths.mjs'

const RUN_ID = '20260817T050707Z-24a6b8f8'
const OTHER_ID = '20260816T010203Z-aaaaaaaa'
const RUN_DIR = `/primary/checkout/output/qa-browser-test/BCIN-9122/runs/${RUN_ID}`
const CLONE_RUN_DIR = `/tmp/.grok/worktrees/repository-qa-skills/2026-08-17-eabc6623/output/qa-browser-test/BCIN-9122/runs/${RUN_ID}`
const REL = 'context/lane_account_selection.json'

const rebase = (path) => rebaseRunScopedPath({ path, runDir: RUN_DIR, runId: RUN_ID })
const rebaseTree = (value) => rebaseRunScopedTree({ value, runDir: RUN_DIR, runId: RUN_ID })

describe('rebaseRunScopedPath', () => {
  it('rebases a clone-absolute path onto the current run directory', () => {
    expect(rebase(`${CLONE_RUN_DIR}/${REL}`)).toBe(join(RUN_DIR, REL))
  })

  it('rebases a clone-absolute path onto a renamed copy whose basename is not the recorded id', () => {
    const runDir = '/tmp/inspect'
    const runId = 'inspect'
    expect(rebaseRunScopedPath({
      path: `${CLONE_RUN_DIR}/${REL}`,
      runDir,
      runId,
    })).toBe(join(runDir, REL))
  })

  it('rebases a repo-relative output/.../runs/<runId>/ path onto the run directory', () => {
    expect(rebase(`output/qa-browser-test/BCIN-9122/runs/${RUN_ID}/scenarios/unit.json`))
      .toBe(join(RUN_DIR, 'scenarios/unit.json'))
  })

  it('is identity when the path is already under the current run directory', () => {
    const current = join(RUN_DIR, REL)
    expect(rebase(current)).toBe(current)
  })

  it('rebases a path that is exactly /runs/<runId> with an optional trailing slash', () => {
    expect(rebase(`/runs/${RUN_ID}`)).toBe(RUN_DIR)
    expect(rebase(`/runs/${RUN_ID}/`)).toBe(RUN_DIR)
  })

  it('leaves a path that belongs to a different run id unchanged', () => {
    const other = `${CLONE_RUN_DIR.replace(RUN_ID, OTHER_ID)}/qa_plan_final.md`
    expect(rebase(other)).toBe(other)
  })

  it('does not treat a coincidental substring as a /runs/<runId>/ path segment', () => {
    const glued = `/tmp/notes/runs${RUN_ID}/not-a-run-file.json`
    const suffixed = `/tmp/output/runs/${RUN_ID}extra/file.json`
    expect(rebase(glued)).toBe(glued)
    expect(rebase(suffixed)).toBe(suffixed)
  })

  it('returns non-strings unchanged so the tree walker can pass them through', () => {
    expect(rebaseRunScopedPath({ path: null, runDir: RUN_DIR, runId: RUN_ID })).toBeNull()
    expect(rebaseRunScopedPath({ path: undefined, runDir: RUN_DIR, runId: RUN_ID })).toBeUndefined()
    expect(rebaseRunScopedPath({ path: 12, runDir: RUN_DIR, runId: RUN_ID })).toBe(12)
  })

  it('leaves a completeness-detail sentence unchanged instead of replacing it with a path', () => {
    const detail = `execution::1 declared the output ${CLONE_RUN_DIR}/${REL} and its relocation destination is not on disk`
    expect(rebase(detail)).toBe(detail)
  })

  it('does not join a .. escape onto the current run directory', () => {
    const traversal = `${CLONE_RUN_DIR}/../../../etc/passwd`
    expect(rebase(traversal)).toBe(traversal)
  })
})

describe('rebaseRunScopedTree', () => {
  it('rebases every string in objects and arrays without mutating the input', () => {
    const input = Object.freeze({
      io: Object.freeze({ path: `${CLONE_RUN_DIR}/${REL}`, bytes: 42, present: true }),
      nested: Object.freeze([`${CLONE_RUN_DIR}/work/a.json`, 7, false, null]),
    })

    expect(rebaseTree(input)).toEqual({
      io: { path: join(RUN_DIR, REL), bytes: 42, present: true },
      nested: [join(RUN_DIR, 'work/a.json'), 7, false, null],
    })
    expect(input.io.path).toBe(`${CLONE_RUN_DIR}/${REL}`)
    expect(input.nested[0]).toBe(`${CLONE_RUN_DIR}/work/a.json`)
  })

  it('leaves numbers, booleans and null unchanged at the root', () => {
    expect(rebaseTree(3)).toBe(3)
    expect(rebaseTree(true)).toBe(true)
    expect(rebaseTree(null)).toBeNull()
  })

  it('rebases a clone-absolute io.path onto a renamed copy whose basename is not the recorded id', () => {
    const runDir = '/tmp/inspect'
    const runId = 'inspect'
    const input = Object.freeze({
      io: Object.freeze({ path: `${CLONE_RUN_DIR}/${REL}`, bytes: 42, present: true }),
    })

    expect(rebaseRunScopedTree({ value: input, runDir, runId })).toEqual({
      io: { path: join(runDir, REL), bytes: 42, present: true },
    })
    expect(input.io.path).toBe(`${CLONE_RUN_DIR}/${REL}`)
  })
})
