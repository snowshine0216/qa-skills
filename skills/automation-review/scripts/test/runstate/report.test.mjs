import { describe, it, expect } from 'vitest'
import { gatherRecord, spectreWarnings } from '../../lib/runstate/report.mjs'

const shot = (over) => ({ tcId: 'TC1', caseId: 'r:2026-11-18:wdio-jenkins:A_WDIO:TC1', name: 'TC1 - a', url: 'http://s.test/runs/1#test_2', runUrl: 'http://s.test/runs/1',
  runId: 1, testId: 2, line: 9, page: { path: 'p', sha256: 'h' }, images: [{ role: 'baseline' }, { role: 'test' }, { role: 'diff' }], reason: null, ...over })

const raw = (spectre) => ({ job: 'A_WDIO', source: 'V', parent: null, build: { number: 4 }, consoleError: null, ...(spectre ? { spectre } : {}) })

describe('gatherRecord.spectre (run.json)', () => {
  it('lists every shot with its case, image count and reason', () => {
    const rec = gatherRecord({ raws: [raw([shot(), shot({ name: 'TC1 - b', images: [], reason: 'only 1 of 3 images on the Spectre run page' })]), raw()], children: [], triggerFailures: [] })
    expect(rec.spectre).toEqual([
      { caseId: 'r:2026-11-18:wdio-jenkins:A_WDIO:TC1', job: 'A_WDIO', build: 4, tcId: 'TC1', name: 'TC1 - a', url: 'http://s.test/runs/1#test_2', images: 3, reason: null },
      { caseId: 'r:2026-11-18:wdio-jenkins:A_WDIO:TC1', job: 'A_WDIO', build: 4, tcId: 'TC1', name: 'TC1 - b', url: 'http://s.test/runs/1#test_2', images: 0, reason: 'only 1 of 3 images on the Spectre run page' },
    ])
  })

  it('a shot copied from an earlier run names it (savedFrom); fresh shots carry no such field', () => {
    const rec = gatherRecord({ raws: [raw([shot({ savedFrom: 'r:2026-11-17' }), shot()])], children: [], triggerFailures: [] })
    expect(rec.spectre.map((s) => s.savedFrom)).toEqual(['r:2026-11-17', undefined])
    expect(rec.spectre[1]).not.toHaveProperty('savedFrom')
  })

  it('spectreWarnings: one line per shot with a reason', () => {
    const rec = gatherRecord({ raws: [raw([shot(), shot({ images: [], reason: 'Spectre run page not read (timeout)' })])], children: [], triggerFailures: [] })
    expect(spectreWarnings(rec.spectre)).toEqual(['spectre: A_WDIO #4 TC1 "TC1 - a": Spectre run page not read (timeout)'])
  })

  it('a shot whose JPEG copies were not made: kept in run.json, one warning naming the roles', () => {
    const rec = gatherRecord({ raws: [raw([shot({ unconverted: ['baseline', 'diff'] }), shot({ unconverted: [] })])], children: [], triggerFailures: [] })
    expect(rec.spectre[0].unconverted).toEqual(['baseline', 'diff'])
    expect(rec.spectre[1]).not.toHaveProperty('unconverted')
    expect(spectreWarnings(rec.spectre)).toEqual([
      'spectre: A_WDIO #4 TC1 "TC1 - a": JPEG copies of baseline, diff not made (sips unavailable or failed); the full-size images are embedded',
    ])
  })
})
