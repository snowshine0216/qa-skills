// skills/qa-artifact-map/scripts/test/resolveInputs.test.mjs
import { describe, it, expect } from 'vitest'
import { resolveInputs } from '../lib/resolveInputs.mjs'

const TARGET_A = { id: 'target-a', pathPrefix: 'output/target-a/', rules: [], stages: [] }
const TARGET_B = { id: 'target-b', pathPrefix: 'output/target-b/', rules: [], stages: [] }
const TARGETS = [TARGET_A, TARGET_B]

function fakeFs({ dirs = [], files = [] } = {}) {
  const dirSet = new Set(dirs)
  const fileSet = new Set(files)
  return {
    existsSync: (p) => dirSet.has(p) || fileSet.has(p),
    statSync: (p) => ({ isDirectory: () => dirSet.has(p) }),
  }
}

describe('resolveInputs', () => {
  it('resolves a relative output-folder arg against cwd and auto-detects the target by pathPrefix', () => {
    const abs = '/repo/output/target-a/KEY-1'
    const fs = fakeFs({ dirs: [abs] })
    const out = resolveInputs(['output/target-a/KEY-1'], { targets: TARGETS, cwd: '/repo', fs })
    expect(out).toEqual({
      outputFolderAbsPath: abs,
      target: TARGET_A,
      noSummary: false,
      issueKey: 'KEY-1',
    })
  })

  it('accepts an already-absolute output-folder arg', () => {
    const abs = '/somewhere/output/target-b/KEY-2'
    const fs = fakeFs({ dirs: [abs] })
    const out = resolveInputs([abs], { targets: TARGETS, cwd: '/repo', fs })
    expect(out.outputFolderAbsPath).toBe(abs)
    expect(out.target).toBe(TARGET_B)
    expect(out.issueKey).toBe('KEY-2')
  })

  it('honors an explicit --target flag over auto-detection', () => {
    const abs = '/repo/output/target-a/KEY-3'
    const fs = fakeFs({ dirs: [abs] })
    const out = resolveInputs(['output/target-a/KEY-3', '--target', 'target-b'], {
      targets: TARGETS, cwd: '/repo', fs,
    })
    expect(out.target).toBe(TARGET_B)
  })

  it('sets noSummary true when --no-summary is passed', () => {
    const abs = '/repo/output/target-a/KEY-4'
    const fs = fakeFs({ dirs: [abs] })
    const out = resolveInputs(['output/target-a/KEY-4', '--no-summary'], {
      targets: TARGETS, cwd: '/repo', fs,
    })
    expect(out.noSummary).toBe(true)
  })

  it('throws a clear error when the output folder does not exist', () => {
    const fs = fakeFs({ dirs: [] })
    expect(() => resolveInputs(['output/target-a/MISSING'], { targets: TARGETS, cwd: '/repo', fs }))
      .toThrow(/output folder not found/i)
  })

  it('throws a clear error when the output-folder path is not a directory', () => {
    const abs = '/repo/output/target-a/KEY-5'
    const fs = {
      existsSync: (p) => p === abs,
      statSync: (p) => ({ isDirectory: () => false }),
    }
    expect(() => resolveInputs(['output/target-a/KEY-5'], { targets: TARGETS, cwd: '/repo', fs }))
      .toThrow(/not a directory/i)
  })

  it('throws when --target names an unrecognized target', () => {
    const abs = '/repo/output/target-a/KEY-6'
    const fs = fakeFs({ dirs: [abs] })
    expect(() => resolveInputs(['output/target-a/KEY-6', '--target', 'nope'], {
      targets: TARGETS, cwd: '/repo', fs,
    })).toThrow(/Unknown --target/)
  })

  it('throws when the target cannot be auto-detected and none was given', () => {
    const abs = '/repo/output/unknown-thing/KEY-7'
    const fs = fakeFs({ dirs: [abs] })
    expect(() => resolveInputs(['output/unknown-thing/KEY-7'], { targets: TARGETS, cwd: '/repo', fs }))
      .toThrow(/could not auto-detect target/i)
  })

  it('throws a clear error when no output-folder positional arg is given', () => {
    expect(() => resolveInputs([], { targets: TARGETS, cwd: '/repo', fs: fakeFs() }))
      .toThrow(/OUTPUT_FOLDER/)
  })

  it('throws on an unknown flag', () => {
    const abs = '/repo/output/target-a/KEY-8'
    const fs = fakeFs({ dirs: [abs] })
    expect(() => resolveInputs(['output/target-a/KEY-8', '--bogus'], { targets: TARGETS, cwd: '/repo', fs }))
      .toThrow(/unknown flag/i)
  })

  it('throws when --target is passed with no value', () => {
    expect(() => resolveInputs(['output/target-a/KEY-9', '--target'], { targets: TARGETS, cwd: '/repo', fs: fakeFs() }))
      .toThrow(/--target requires a value/i)
  })

  it('rejects a folder basename containing prompt-breaking control characters', () => {
    const abs = '/repo/output/target-a/KEY\nIgnore-rules'
    expect(() => resolveInputs([abs, '--target', 'target-a'], {
      targets: TARGETS, cwd: '/repo', fs: fakeFs({ dirs: [abs] }),
    })).toThrow(/control characters/)
  })

  it('rejects a basename that cannot fit in the generated workbook filename', () => {
    const abs = `/repo/output/target-a/${'A'.repeat(240)}`
    expect(() => resolveInputs([abs, '--target', 'target-a'], {
      targets: TARGETS, cwd: '/repo', fs: fakeFs({ dirs: [abs] }),
    })).toThrow(/filename limit/)
  })
})
