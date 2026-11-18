import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SHOT_ROLES, mediaHrefs, shotUrls } from '../../../../lib/adapters/wdio-jenkins/parse/spectrePage.mjs'

const page = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'spectre-run-4975.html'), 'utf8')
const RUN = 'http://10.23.33.4:3000/projects/wdio_ci/suites/reset-reset-from-info-window/runs/4975'

describe('mediaHrefs (Spectre run page)', () => {
  it('takes the first three distinct /media/ hrefs inside <tr id="test_<id>">, entities decoded', () => {
    expect(mediaHrefs(page, 8112343)).toEqual({
      hrefs: ['/media/AAAbaseline8112343?sha=b3a1d0483db65676', '/media/BBBtest8112343?sha=90302204c1f20373&v=2', '/media/CCCdiff8112343?sha=9852412eb217f4db'],
      from: 'row',
    })
  })

  it('a row with fewer than three falls back to the nearest hrefs after test_<id> within 8 KB', () => {
    expect(mediaHrefs(page, 8112348).hrefs).toHaveLength(3)
    expect(mediaHrefs(page, 8112348).from).toBe('nearby')
  })

  it('finds an id only mentioned outside a row through the 8 KB fallback', () => {
    expect(mediaHrefs(page, 8112399)).toEqual({ hrefs: ['/media/III1?sha=6', '/media/JJJ2?sha=7', '/media/KKK3?sha=8'], from: 'nearby' })
  })

  it('returns nothing for an id that is not on the page', () => {
    expect(mediaHrefs(page, 1)).toEqual({ hrefs: [], from: null })
    expect(mediaHrefs('', 1)).toEqual({ hrefs: [], from: null })
  })
})

describe('shotUrls', () => {
  it('resolves the three hrefs against the run URL as baseline, test, diff', () => {
    expect(SHOT_ROLES).toEqual(['baseline', 'test', 'diff'])
    expect(shotUrls(page, RUN, 8112343)).toEqual({
      ok: true,
      urls: [
        { role: 'baseline', url: 'http://10.23.33.4:3000/media/AAAbaseline8112343?sha=b3a1d0483db65676' },
        { role: 'test', url: 'http://10.23.33.4:3000/media/BBBtest8112343?sha=90302204c1f20373&v=2' },
        { role: 'diff', url: 'http://10.23.33.4:3000/media/CCCdiff8112343?sha=9852412eb217f4db' },
      ],
    })
  })

  it('skips an href on another host (only the Spectre host is fetched)', () => {
    const out = shotUrls(page, RUN, 8112350)
    expect(out.ok).toBe(true)
    expect(out.urls.map((u) => u.url)).toEqual([
      'http://10.23.33.4:3000/media/EEEbaseline?sha=2', 'http://10.23.33.4:3000/media/GGGtest?sha=4', 'http://10.23.33.4:3000/media/HHHdiff?sha=5',
    ])
  })

  it('fewer than three → not ok, with the reason', () => {
    expect(shotUrls('<tr id="test_5"><a href="/media/x"></a></tr>', RUN, 5)).toEqual({
      ok: false, urls: [{ role: 'baseline', url: 'http://10.23.33.4:3000/media/x' }], reason: 'only 1 of 3 images on the Spectre run page',
    })
    expect(shotUrls(page, RUN, 1)).toEqual({ ok: false, urls: [], reason: 'test_1 not on the Spectre run page' })
  })
})
