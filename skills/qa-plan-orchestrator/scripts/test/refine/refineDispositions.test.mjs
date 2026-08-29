// Moved and merged out of refine.mjs (batch-7, step 6: disposition
// validation) — physical home is now lib/refine/refineDispositions.mjs.
// Combines ../refine.diffPrompt.test.mjs (buildRefineDiffPrompt) and
// ../refine.dispositionsShape.test.mjs (validateRefineDispositionsShape),
// both deleted, plus NEW coverage for loadExistingDispositionsOrThrow, which
// previously had no direct unit test (only indirect exercise via the
// subprocess suites — refine.runSmoke.test.mjs's REFINE_DISPOSITIONS_INVALID
// case, cliMatrix.refine.test.mjs's exit-1 pin — both unchanged by this move).
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildRefineDiffPrompt, validateRefineDispositionsShape, loadExistingDispositionsOrThrow } from '../../lib/refine/refineDispositions.mjs'

const BASE_ARGS = {
  featureId: 'BCIN-9500',
  finalPath: '/run/qa_plan_final.md',
  contextDir: '/run/context',
  spinePath: '/run/coverage_spine.json',
  dispositionsPath: '/run/refine_dispositions.json',
}

describe('buildRefineDiffPrompt — spine annotation reflects the real refresh outcome (Finding 1)', () => {
  it('refreshed: says the spine WAS re-resolved against this round\'s new evidence', () => {
    const prompt = buildRefineDiffPrompt({ ...BASE_ARGS, spineStatus: 'refreshed' })
    expect(prompt).toContain(BASE_ARGS.spinePath)
    expect(prompt).toMatch(/re-resolved against this round's new evidence/)
    expect(prompt).not.toMatch(/re-run coverage_spine\.json dimensions, if present/)
    expect(prompt).not.toMatch(/NOT re-resolved this round/)
  })

  it('stale: says this is the EXISTING spine, NOT re-resolved this round, and may lag', () => {
    const prompt = buildRefineDiffPrompt({ ...BASE_ARGS, spineStatus: 'stale' })
    expect(prompt).toContain(BASE_ARGS.spinePath)
    expect(prompt).toMatch(/EXISTING spine — NOT re-resolved this round; may lag the new evidence/)
    expect(prompt).not.toMatch(/re-resolved against this round's new evidence/)
  })

  it('absent: omits the spine line entirely — there is nothing at spinePath to point at', () => {
    const prompt = buildRefineDiffPrompt({ ...BASE_ARGS, spineStatus: 'absent' })
    expect(prompt).not.toContain(BASE_ARGS.spinePath)
    expect(prompt).not.toMatch(/coverage_spine\.json/)
    // The rest of the prompt (baseline, context dir, output instruction) is untouched.
    expect(prompt).toContain(BASE_ARGS.finalPath)
    expect(prompt).toContain(BASE_ARGS.contextDir)
    expect(prompt).toContain(BASE_ARGS.dispositionsPath)
  })
})

describe('validateRefineDispositionsShape', () => {
  it('accepts a well-formed dispositions payload covering all four verbs', () => {
    const json = {
      dispositions: [
        { scenario_title: 'A <P1>', disposition: 'no-change', reason: 'evidence does not touch it' },
        { scenario_title: 'B <P1>', disposition: 'merge-into', target_title: 'A <P1>', reason: 'late figma shows same flow' },
        { scenario_title: 'C <P1>', disposition: 'supersede', target_title: 'A <P1>', reason: 'differently scoped now' },
        { scenario_title: 'D <P2>', disposition: 'add', reason: 'new evidence', category: 'Cat', subcategory: 'Sub', steps: [{ action: 'Do the new thing', expected: 'The new thing works' }] },
      ],
    }
    expect(validateRefineDispositionsShape(json)).toEqual({ ok: true, errors: [] })
  })

  it('rejects a payload missing the dispositions array', () => {
    const r = validateRefineDispositionsShape({})
    expect(r.ok).toBe(false)
    expect(r.errors[0]).toMatch(/dispositions.*array/)
  })

  it('rejects an unknown disposition value', () => {
    const r = validateRefineDispositionsShape({ dispositions: [{ scenario_title: 'A', disposition: 'delete', reason: 'x' }] })
    expect(r.ok).toBe(false)
    expect(r.errors[0]).toMatch(/disposition "delete"/)
  })

  it('rejects a merge-into/supersede row missing target_title', () => {
    const r = validateRefineDispositionsShape({ dispositions: [{ scenario_title: 'A', disposition: 'merge-into', reason: 'x' }] })
    expect(r.ok).toBe(false)
    expect(r.errors[0]).toMatch(/target_title is required/)
  })

  it('rejects an add row missing category or subcategory', () => {
    const r = validateRefineDispositionsShape({ dispositions: [{ scenario_title: 'A', disposition: 'add', reason: 'x' }] })
    expect(r.ok).toBe(false)
    expect(r.errors).toEqual(expect.arrayContaining([
      expect.stringMatching(/category is required/),
      expect.stringMatching(/subcategory is required/),
    ]))
  })

  it('rejects an add row with no executable action and expected-result steps', () => {
    const r = validateRefineDispositionsShape({
      dispositions: [{ scenario_title: 'A', disposition: 'add', reason: 'x', category: 'Cat', subcategory: 'Sub', steps: [] }],
    })
    expect(r.ok).toBe(false)
    expect(r.errors).toEqual(expect.arrayContaining([
      expect.stringMatching(/steps.*at least one/i),
    ]))
  })

  it('rejects same-title supersede without steps and still accepts different-title supersede without steps', () => {
    const sameTitle = validateRefineDispositionsShape({
      dispositions: [{
        scenario_title: '<P1> Truthy Last Updated renders locale-formatted time beside row and column counts',
        disposition: 'supersede',
        target_title: 'Truthy Last Updated renders locale-formatted time beside row and column counts',
        reason: 'bind the oracle',
      }],
    })
    expect(sameTitle.ok).toBe(false)
    expect(sameTitle.errors).toEqual(expect.arrayContaining([
      expect.stringMatching(/steps.*at least one/i),
    ]))
    const renamed = validateRefineDispositionsShape({
      dispositions: [{ scenario_title: 'B <P1>', disposition: 'supersede', target_title: 'A <P1>', reason: 'differently scoped now' }],
    })
    expect(renamed).toEqual({ ok: true, errors: [] })
  })

  it('rejects a row missing scenario_title or reason', () => {
    const r = validateRefineDispositionsShape({ dispositions: [{ disposition: 'no-change' }] })
    expect(r.ok).toBe(false)
    expect(r.errors).toEqual(expect.arrayContaining([
      expect.stringMatching(/scenario_title is required/),
      expect.stringMatching(/reason is required/),
    ]))
  })

  it('rejects agent fields that inject a Markdown structural newline', () => {
    const r = validateRefineDispositionsShape({ dispositions: [{
      scenario_title: 'A', disposition: 'add', reason: 'x', category: 'Cat\n## Journey Synthesis Table', subcategory: 'Sub',
      steps: [{ action: 'Do', expected: 'Done' }],
    }] })
    expect(r.ok).toBe(false)
    expect(r.errors.join(' ')).toMatch(/must not contain line breaks/)
  })

  it('collects errors for every offending row, not just the first', () => {
    const r = validateRefineDispositionsShape({
      dispositions: [
        { scenario_title: '', disposition: 'no-change', reason: '' },
        { scenario_title: 'A', disposition: 'bogus', reason: 'x' },
      ],
    })
    expect(r.errors.length).toBeGreaterThanOrEqual(3)
  })
})

// New coverage (batch-7): loadExistingDispositionsOrThrow previously had no
// direct unit test.
describe('loadExistingDispositionsOrThrow', () => {
  let runDir
  afterEach(() => { if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined } })

  it('returns null (dispatch needed) when the file does not exist (ENOENT)', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-dispositions-'))
    const result = await loadExistingDispositionsOrThrow(join(runDir, 'refine_dispositions.json'))
    expect(result).toBeNull()
  })

  it('returns the parsed JSON when the file exists and is valid', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-dispositions-'))
    const path = join(runDir, 'refine_dispositions.json')
    writeFileSync(path, JSON.stringify({ dispositions: [{ scenario_title: 'A', disposition: 'no-change', reason: 'x' }] }))
    const result = await loadExistingDispositionsOrThrow(path)
    expect(result).toEqual({ dispositions: [{ scenario_title: 'A', disposition: 'no-change', reason: 'x' }] })
  })

  it('throws REFINE_DISPOSITIONS_MALFORMED (naming the path) on invalid JSON, rather than silently re-dispatching', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-dispositions-'))
    const path = join(runDir, 'refine_dispositions.json')
    writeFileSync(path, '{ not valid json')
    await expect(loadExistingDispositionsOrThrow(path)).rejects.toThrow(/REFINE_DISPOSITIONS_MALFORMED/)
    await expect(loadExistingDispositionsOrThrow(path)).rejects.toThrow(new RegExp(path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  })
})
