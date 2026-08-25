// Pure seam of commitCanonicalResult.mjs — reducing an attempts/ directory listing to
// candidate generation numbers. Inside commitUnitLocked this was a `.map(Number).filter(...)`
// chain fused with an existsSync probe, so the "which names even look like a generation"
// question could not be asked without a run directory on disk.
import { afterEach, describe, it, expect, vi } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseAttemptGenerations, resolveCanonicalResult } from '../../lib/unit-commit/commitCanonicalResult.mjs'
import { attemptResultPath } from '../../lib/unit-commit/unitContainer.mjs'
import { canonicalResultSha256 } from '../../lib/unit-commit/currentGenerationFence.mjs'

const copyBoundary = vi.hoisted(() => ({ afterCopy: null }))

vi.mock('node:fs/promises', async (importOriginal) => {
  const original = await importOriginal()
  return {
    ...original,
    copyFile: async (...args) => {
      await original.copyFile(...args)
      copyBoundary.afterCopy?.(...args)
    },
  }
})

afterEach(() => {
  copyBoundary.afterCopy = null
})

describe('parseAttemptGenerations', () => {
  it('keeps positive integer directory names, in listing order', () => {
    expect(parseAttemptGenerations(['1', '2', '10'])).toEqual([1, 2, 10])
  })

  it('drops the sibling scratch/ directory', () => {
    // buildExecutionRequests mkdirs attempts/<gen>/scratch/ for every dispatch, so `scratch`
    // is the one non-numeric name guaranteed to appear next to real generations.
    expect(parseAttemptGenerations(['1', 'scratch'])).toEqual([1])
  })

  it('drops a stray .DS_Store', () => {
    // macOS drops one into every folder Finder visits — the same class of bug
    // unitContainer.mjs's listUnitDirNames documents.
    expect(parseAttemptGenerations(['.DS_Store', '1'])).toEqual([1])
  })

  it('drops 0 and negative names — a generation is 1-based', () => {
    expect(parseAttemptGenerations(['0', '-1', '1'])).toEqual([1])
  })

  it('drops non-integer numerics', () => {
    expect(parseAttemptGenerations(['1.5', '2'])).toEqual([2])
  })

  it('drops the empty and whitespace names Number() would coerce to 0', () => {
    // Number('') and Number('  ') are both 0, not NaN — without the `>= 1` bound these
    // would survive the Number.isInteger check.
    expect(parseAttemptGenerations(['', '   ', '3'])).toEqual([3])
  })

  it('returns an empty list for an empty listing', () => {
    expect(parseAttemptGenerations([])).toEqual([])
  })
})

describe('resolveCanonicalResult — explicit source ownership', () => {
  it('rejects a missing explicitly booked attempt instead of falling back to canonical', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'explicit-source-'))
    const containerDir = join(runDir, 'scenarios', 'scenario-01')
    mkdirSync(containerDir, { recursive: true })
    writeFileSync(join(containerDir, 'result.json'), JSON.stringify({
      scenario_id: 'scenario-01', status: 'pass', observations: ['stale-canonical'],
    }))
    const outputPath = attemptResultPath(runDir, 'scenario', 'scenario-01', 2)

    await expect(resolveCanonicalResult({
      runDir, kind: 'scenario', unitId: 'scenario-01', generation: 2, containerDir, outputPath,
    })).rejects.toMatchObject({ code: 'BOOKED_OUTPUT_MISSING' })
    rmSync(runDir, { recursive: true, force: true })
  })

  it('keeps the validated current-attempt bytes authoritative across a stale canonical overwrite', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'promotion-race-'))
    const unitId = 'scenario-race'
    const containerDir = join(runDir, 'scenarios', unitId)
    const outputPath = attemptResultPath(runDir, 'scenario', unitId, 2)
    const current = {
      scenario_id: unitId, status: 'pass', observations: ['generation-2'],
    }
    const stale = {
      scenario_id: unitId, status: 'fail', observations: ['abandoned-generation-1'],
    }
    mkdirSync(join(containerDir, 'attempts', '2'), { recursive: true })
    writeFileSync(outputPath, JSON.stringify(current))
    copyBoundary.afterCopy = (_source, destination) => {
      writeFileSync(destination, JSON.stringify(stale))
    }

    const resolved = await resolveCanonicalResult({
      runDir, kind: 'scenario', unitId, generation: 2, containerDir, outputPath,
    })

    expect(resolved.result).toEqual(current)
    expect(canonicalResultSha256(resolved.result)).toBe(canonicalResultSha256(current))
    rmSync(runDir, { recursive: true, force: true })
  })
})
