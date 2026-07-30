// The screenshots a result.json CITES as evidence, split into the ones that name a
// location and the ones that do not.
//
// Why this is worth its own module and its own suite: an observed-io row is
// `declared: false`, so it can never raise a violation — which means a WRONG path
// lands as `present: false` and reads to a human as evidence LOSS that never
// happened. There is no loud failure mode here, so the discriminator between "this
// names a file" and "this is a bare name I would have to guess at" is the entire
// safety property, and it is tested rather than asserted in a comment.
import { describe, it, expect } from 'vitest'
import { citedScreenshotPaths } from '../../lib/trace/citedScreenshots.mjs'

const RELATIVE = 'scenarios/campaign_a:master/screenshots/002-small-viewport.png'
const OBJECT_RELATIVE = 'objects/SUB_EmailBursting/screenshots/031-no-bursting.png'

describe('citedScreenshotPaths — the three citation fields', () => {
  it('collects errors[].screenshot', () => {
    const { runRelative } = citedScreenshotPaths({ errors: [{ screenshot: RELATIVE }] })
    expect(runRelative).toEqual([RELATIVE])
  })

  it('collects verification[].screenshots', () => {
    const { runRelative } = citedScreenshotPaths({ verification: [{ screenshots: [RELATIVE] }] })
    expect(runRelative).toEqual([RELATIVE])
  })

  // The field whose missing example produced every bare path on BCIN-8194's run.
  it('collects check_results[].screenshots', () => {
    const { runRelative } = citedScreenshotPaths({ check_results: [{ screenshots: [RELATIVE] }] })
    expect(runRelative).toEqual([RELATIVE])
  })

  it('collects from all three at once, deduped and sorted', () => {
    const { runRelative } = citedScreenshotPaths({
      errors: [{ screenshot: OBJECT_RELATIVE }, { screenshot: OBJECT_RELATIVE }],
      verification: [{ screenshots: [RELATIVE, OBJECT_RELATIVE] }],
      check_results: [{ screenshots: [RELATIVE] }],
    })
    // Deduped because artifactLedger keys one entry per PATH: the same screenshot
    // cited by an error and a check is one artifact seen twice, and two rows would
    // double every count downstream.
    expect(runRelative).toEqual([OBJECT_RELATIVE, RELATIVE])
  })
})

describe('citedScreenshotPaths — what is NOT a usable path', () => {
  // The whole reason the contract PR had to land first. A bare name is not a
  // location: the same filename occurs under more than one unit, so resolving it
  // against a guessed directory is precisely what stageDeclaredIo.mjs forbids —
  // and here the wrong answer is silent.
  it('refuses a bare filename rather than resolving it', () => {
    const result = citedScreenshotPaths({ check_results: [{ screenshots: ['002-small-viewport-1024x768.png'] }] })

    expect(result.runRelative).toEqual([])
    expect(result.unresolvable).toEqual(['002-small-viewport-1024x768.png'])
  })

  // An absolute path is a path, but not one INSIDE this run — it names the
  // executor's own machine, and a row for it would file a hash of a file the run
  // does not own.
  it('refuses an absolute path', () => {
    const abs = '/tmp/somewhere/002-shot.png'
    expect(citedScreenshotPaths({ errors: [{ screenshot: abs }] }))
      .toEqual({ runRelative: [], unresolvable: [abs] })
  })

  it.each([
    ['a parent-escaping path', '../other-run/screenshots/002.png'],
    ['a dot segment', 'scenarios/a/./screenshots/002.png'],
    ['a windows-style path', 'scenarios\\a\\screenshots\\002.png'],
  ])('refuses %s', (_label, path) => {
    const result = citedScreenshotPaths({ verification: [{ screenshots: [path] }] })
    expect(result.runRelative).toEqual([])
    expect(result.unresolvable).toEqual([path])
  })

  // Both halves are reported, always. Dropping the unusable ones silently would
  // make a legacy run's broken citations look like a run that cited nothing, and
  // those are opposite findings.
  it('reports both halves when a result mixes shapes, as BCIN-8194 does', () => {
    const result = citedScreenshotPaths({
      errors: [{ screenshot: RELATIVE }],
      check_results: [{ screenshots: ['002-bare.png', '003-bare.png'] }],
    })

    expect(result.runRelative).toEqual([RELATIVE])
    expect(result.unresolvable).toEqual(['002-bare.png', '003-bare.png'])
  })
})

describe('citedScreenshotPaths — degenerate input', () => {
  // This runs on the commit path of a live pipeline against a file an LLM wrote, so
  // every shape below is a real possibility rather than a defensive flourish.
  it.each([
    ['null', null],
    ['a non-object', 42],
    ['an array', []],
    ['an empty object', {}],
    ['non-array fields', { errors: 'x', verification: 3, check_results: null }],
    ['rows that are not objects', { errors: [null, 7, 'x'], verification: [null] }],
    ['screenshots that are not strings', { verification: [{ screenshots: [null, 3, {}] }] }],
    ['an empty-string citation', { errors: [{ screenshot: '' }] }],
  ])('answers two empty lists for %s', (_label, input) => {
    expect(citedScreenshotPaths(input)).toEqual({ runRelative: [], unresolvable: [] })
  })

  it('never throws, whatever it is handed', () => {
    expect(() => citedScreenshotPaths(undefined)).not.toThrow()
  })
})
