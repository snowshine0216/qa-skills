// P0-1 (adversarial review): the OLD commit-phase sequence was
// rename(finalPath -> archive) then writeFile(finalPath, plan) — a kill between
// those two steps left qa_plan_final.md ABSENT with no self-heal (the next
// invocation's readFile(finalPath) throws uncaught ENOENT). commitRefinedPlan
// replaces it with write-temp -> copy-archive -> atomic-rename, so finalPath is
// never absent at any prefix of the sequence. A real SIGKILL mid-write is not
// practically simulable from a test — instead we (a) pin the exact call ORDER via
// injectable fsOps that record invocations, and (b) pin that a thrown error after
// each step still leaves finalPath holding VALID old-or-new content on the real
// filesystem (a kill would leave the same on-disk state; a thrown error is the
// closest practical equivalent to "a kill happened here").
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { writeFile, copyFile, rename } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { commitRefinedPlan } from '../../lib/refine/commitRefinedPlan.mjs'

function makeRunDir() {
  return mkdtempSync(join(tmpdir(), 'qpo-refine-commit-'))
}

function paths(runDir) {
  return {
    finalPath: join(runDir, 'qa_plan_final.md'),
    archivePath: join(runDir, 'qa_plan_final_pre-refine_TS.md'),
    tempPath: join(runDir, 'qa_plan_final_TS.tmp'),
  }
}

describe('commitRefinedPlan — op ordering (P0-1)', () => {
  let runDir

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('calls writeFile(temp) -> copyFile(final, archive) -> rename(temp, final), in that exact order', async () => {
    runDir = makeRunDir()
    const { finalPath, archivePath, tempPath } = paths(runDir)
    writeFileSync(finalPath, 'OLD PLAN', 'utf8')

    const calls = []
    const fsOps = {
      writeFile: async (...args) => { calls.push(['writeFile', args[0], args[1]]); return writeFile(...args) },
      copyFile: async (...args) => { calls.push(['copyFile', args[0], args[1]]); return copyFile(...args) },
      rename: async (...args) => { calls.push(['rename', args[0], args[1]]); return rename(...args) },
    }

    await commitRefinedPlan({ finalPath, archivePath, tempPath, plan: 'NEW PLAN', fsOps })

    expect(calls.map((c) => c[0])).toEqual(['writeFile', 'copyFile', 'rename'])
    expect(calls[0]).toEqual(['writeFile', tempPath, 'NEW PLAN'])
    expect(calls[1]).toEqual(['copyFile', finalPath, archivePath])
    expect(calls[2]).toEqual(['rename', tempPath, finalPath])
  })

  it('on success: finalPath holds the NEW plan, archivePath holds the OLD plan, temp is gone', async () => {
    runDir = makeRunDir()
    const { finalPath, archivePath, tempPath } = paths(runDir)
    writeFileSync(finalPath, 'OLD PLAN', 'utf8')

    await commitRefinedPlan({ finalPath, archivePath, tempPath, plan: 'NEW PLAN', fsOps: { writeFile, copyFile, rename } })

    expect(readFileSync(finalPath, 'utf8')).toBe('NEW PLAN')
    expect(readFileSync(archivePath, 'utf8')).toBe('OLD PLAN')
    expect(existsSync(tempPath)).toBe(false)
  })

  it('a kill (thrown error) right after step 1 (writeFile temp) leaves finalPath at the OLD content — never absent', async () => {
    runDir = makeRunDir()
    const { finalPath, archivePath, tempPath } = paths(runDir)
    writeFileSync(finalPath, 'OLD PLAN', 'utf8')

    const KILL = new Error('SIMULATED_KILL_AFTER_WRITE_TEMP')
    const fsOps = {
      writeFile: async (...args) => writeFile(...args),
      copyFile: async () => { throw KILL },
      rename: async (...args) => rename(...args),
    }

    await expect(commitRefinedPlan({ finalPath, archivePath, tempPath, plan: 'NEW PLAN', fsOps }))
      .rejects.toThrow('SIMULATED_KILL_AFTER_WRITE_TEMP')

    expect(existsSync(finalPath)).toBe(true)
    expect(readFileSync(finalPath, 'utf8')).toBe('OLD PLAN')
    expect(existsSync(archivePath)).toBe(false)
  })

  it('a kill (thrown error) right after step 2 (copyFile archive) leaves finalPath at the OLD content — never absent', async () => {
    runDir = makeRunDir()
    const { finalPath, archivePath, tempPath } = paths(runDir)
    writeFileSync(finalPath, 'OLD PLAN', 'utf8')

    const KILL = new Error('SIMULATED_KILL_AFTER_COPY_ARCHIVE')
    const fsOps = {
      writeFile: async (...args) => writeFile(...args),
      copyFile: async (...args) => copyFile(...args),
      rename: async () => { throw KILL },
    }

    await expect(commitRefinedPlan({ finalPath, archivePath, tempPath, plan: 'NEW PLAN', fsOps }))
      .rejects.toThrow('SIMULATED_KILL_AFTER_COPY_ARCHIVE')

    // finalPath is STILL the old plan (copyFile never touches finalPath itself), and
    // the archive already safely holds the old content too — both are valid.
    expect(readFileSync(finalPath, 'utf8')).toBe('OLD PLAN')
    expect(readFileSync(archivePath, 'utf8')).toBe('OLD PLAN')
  })
})
