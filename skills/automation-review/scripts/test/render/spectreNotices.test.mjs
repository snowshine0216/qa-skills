import { describe, expect, it } from 'vitest'
import { buildModel } from '../../lib/render/model.mjs'
import { renderPage } from '../../lib/render/shell.mjs'
import { spectreNotices } from '../../lib/render/spectreNotices.mjs'
import { syntheticInput } from './fixtures/synthetic.mjs'

const GONE = 'Spectre run 11489 is gone (HTTP 404): Spectre keeps only the newest runs of a suite, so its images can no longer be fetched'
const shot = (over = {}) => ({
  caseId: 'afternoon:2026-11-20-2:wdio-jenkins:ColorThemeRed_WDIO:TC84221', job: 'ColorThemeRed_WDIO', build: 74, tcId: 'TC84221',
  name: 'TC84221 - prompt page - red', url: 'http://s.test/runs/11489#test_1', images: 0, reason: GONE, ...over,
})

describe('spectreNotices (run.json gather.spectre → one notice per case with missing images)', () => {
  it('no shots, or every shot complete (a conversion note alone is not missing) → no notice', () => {
    expect(spectreNotices()).toEqual([])
    expect(spectreNotices([shot({ images: 3, reason: null }), shot({ images: 3, reason: null, unconverted: ['diff'] })])).toEqual([])
  })

  it('counts the shots without all three images per case and names each distinct reason once', () => {
    const other = GONE.replace('11489', '11483')
    const shots = [
      shot(),
      shot({ name: 'TC84221 - shareDossierDialog - red', url: 'http://s.test/runs/11483#test_2', reason: other }),
      shot({ name: 'TC84221 - third', url: 'http://s.test/runs/11483#test_3', reason: other }),
      shot({ caseId: 'x:TC1', job: 'Reset_WDIO', build: 76, tcId: 'TC1', name: 'a', images: 3, reason: null }),
      shot({ caseId: 'x:TC1', job: 'Reset_WDIO', build: 76, tcId: 'TC1', name: 'b', images: 2, reason: 'diff not downloaded (x)' }),
    ]
    expect(spectreNotices(shots)).toEqual([
      `TC84221 (ColorThemeRed_WDIO #74): 3 of 3 screenshot mismatches have no Spectre images. ${GONE}; ${other}`,
      'TC1 (Reset_WDIO #76): 1 of 2 screenshot mismatches have no Spectre images. diff not downloaded (x)',
    ])
  })
})

describe('spectreNotices with shots reused from an earlier run (F1i)', () => {
  it('every shot of a case recovered → no notice', () => {
    expect(spectreNotices([shot({ images: 3, reason: null, savedFrom: 'afternoon:2026-11-20' })])).toEqual([])
  })

  it('some still missing → the notice also says how many were reused and from which run', () => {
    const shots = [
      shot({ images: 3, reason: null, savedFrom: 'afternoon:2026-11-20' }),
      shot({ images: 3, reason: null, savedFrom: 'afternoon:2026-11-19' }),
      shot({ name: 'TC84221 - b' }),
    ]
    expect(spectreNotices(shots)).toEqual([
      `TC84221 (ColorThemeRed_WDIO #74): 1 of 3 screenshot mismatches have no Spectre images; 2 reused from afternoon:2026-11-20, afternoon:2026-11-19. ${GONE}`,
    ])
  })
})

describe('the page shows the Spectre notice under the title', () => {
  it('renders the notice box when run.json gather.spectre has missing images, none otherwise', () => {
    const plain = syntheticInput()
    const missing = { ...plain, run: { ...plain.run, gather: { ...plain.run.gather, spectre: [shot()] } } }
    expect(renderPage(buildModel(plain))).not.toContain('<b>Spectre images.</b>')
    expect(renderPage(buildModel(missing))).toContain(`<b>Spectre images.</b> TC84221 (ColorThemeRed_WDIO #74): 1 of 1 screenshot mismatches have no Spectre images. ${GONE}</div>`)
  })
})
