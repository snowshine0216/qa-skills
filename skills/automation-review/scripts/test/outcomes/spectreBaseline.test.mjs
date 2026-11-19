// T22b (SPEC-outcomes "Baseline updated"): Spectre shot refs, saved run-page row facts, the
// baseline key and the baseline shot record. Pure.
import { describe, expect, it } from 'vitest'
import { baselineKeyOf, baselineShotOf, baselineUrlOf, baselineValueOf, parameterize, shotEntriesOf, shotRefOf, shotRowFacts } from '../../lib/outcomes/spectreBaseline.mjs'

const URL_1 = 'http://10.23.33.4:3000/projects/wdio_ci/suites/reset/runs/11473#test_8129783'
const DEPLOYED = "<tr id=\"test_8129783\" class=\"test test--fail\">\n  <th>\n    <span class=\"test__name\">TC83617 - Info window &amp; phone view</span>\n    <p>\n      <small class=\"text-muted\">\n        Browser: linux chrome-headless-shell\n      </small>\n    </p>\n    <p>\n      <small class=\"text-muted\">\n        Size: 1000*800px\n      </small>\n    </p>\n  </th>\n  <td>x</td>\n</tr>"
const UPSTREAM = '<tr id="test_77" class="test test--fail"><th><span class="test__name"><a href="http://src">Grid</a></span><p><small class="text-muted">chrome, 1280x720</small></p></th></tr>'
const page = (...rows) => `<html><table><tbody>${rows.join('\n')}</tbody></table></html>`

describe('parameterize (Rails String#parameterize)', () => {
  it.each([
    ['WDIO_CI reset TC84218 - TOC Panel linux chrome-headless-shell 1000*800px', 'wdio_ci-reset-tc84218-toc-panel-linux-chrome-headless-shell-1000-800px'],
    ['  Já --  Ünïcode!! ', 'ja-unicode'],
    ['a__b', 'a__b'],
  ])('%s', (text, expected) => expect(parameterize(text)).toBe(expected))
})

describe('shotRefOf', () => {
  it('reads origin, project, suite, run and test id from a shot URL', () => {
    expect(shotRefOf(URL_1)).toEqual({ origin: 'http://10.23.33.4:3000', project: 'wdio_ci', suite: 'reset', run: 11473, testId: 8129783 })
  })
  it('is null for anything else', () => {
    ;['http://h/projects/p/suites/s/runs/1', 'not a url', null, 'http://h/runs/1#test_2'].forEach((u) => expect(shotRefOf(u)).toBeNull())
  })
})

describe('shotRowFacts', () => {
  it('the deployed markup: name (entities decoded), Browser: and Size: lines', () => {
    expect(shotRowFacts(page(DEPLOYED), 8129783)).toEqual({ name: 'TC83617 - Info window & phone view', browser: 'linux chrome-headless-shell', size: '1000*800px' })
  })
  it('the upstream markup: a linked name and one "browser, size" line', () => {
    expect(shotRowFacts(page(UPSTREAM), 77)).toEqual({ name: 'Grid', browser: 'chrome', size: '1280x720' })
  })
  it('null when the row is missing or incomplete (test_1 never matches test_12)', () => {
    expect(shotRowFacts(page(DEPLOYED), 812978)).toBeNull()
    expect(shotRowFacts(page('<tr id="test_5" class="test"><th><span class="test__name">X</span></th></tr>'), 5)).toBeNull()
    expect(shotRowFacts(null, 5)).toBeNull()
  })
})

describe('baselineKeyOf / baselineUrlOf', () => {
  const ref = shotRefOf('http://10.23.33.4:3000/projects/wdio_ci/suites/reset/runs/11493#test_8143360')
  const facts = { name: 'TC84218 - TOC Panel', browser: 'linux chrome-headless-shell', size: '1000*800px' }
  it('the key checked live on 2026-11-19', () => {
    expect(baselineKeyOf(ref, facts)).toBe('wdio_ci-reset-tc84218-toc-panel-linux-chrome-headless-shell-1000-800px')
    expect(baselineUrlOf(ref, 'a-b')).toBe('http://10.23.33.4:3000/baselines/a-b.json')
  })
  it('null without row facts', () => expect(baselineKeyOf(ref, null)).toBeNull())
})

describe('baselineShotOf / baselineValueOf', () => {
  const record = { id: 41120, test_id: 4018327, updated_at: '2025-07-15T07:34:07.781Z', key: 'k' }
  it('the record test id and updated_at (seconds), or nulls when not read', () => {
    expect(baselineShotOf(8143360, 'k', record)).toEqual({ key: 'k', failTestId: 8143360, baselineTestId: 4018327, baselineUpdatedAt: '2025-07-15T07:34:07Z' })
    expect(baselineShotOf(8143360, 'k', null)).toEqual({ key: 'k', failTestId: 8143360, baselineTestId: null, baselineUpdatedAt: null })
    expect(baselineShotOf(8143360, null, { test_id: 'x', updated_at: 'never' })).toEqual({ key: null, failTestId: 8143360, baselineTestId: null, baselineUpdatedAt: null })
  })
  it('the value: updated from the shots (an old baseline = false, a newer one = true)', () => {
    expect(baselineValueOf([baselineShotOf(8143360, 'k', record)]).updated).toBe(false)
    expect(baselineValueOf([baselineShotOf(8143360, 'k', { test_id: 8143360, updated_at: '2026-11-19T01:00:00Z' })])).toEqual({
      updated: true, shots: [{ key: 'k', failTestId: 8143360, baselineTestId: 8143360, baselineUpdatedAt: '2026-11-19T01:00:00Z' }],
    })
    expect(baselineValueOf([])).toEqual({ updated: null, shots: [] })
  })
})

describe('shotEntriesOf', () => {
  it("a case's spectre-run evidence (url + saved page path), distinct, at most 3, in order", () => {
    const run = (n) => ({ kind: 'spectre-run', path: 'evidence/_spectre/run-1.html', url: `http://h/projects/p/suites/s/runs/1#test_${n}`, sha256: 'a'.repeat(64) })
    const kase = { evidence: [{ kind: 'spec-source', path: 'x', url: null }, run(1), { kind: 'spectre-test', path: 'y', url: 'z' }, run(1), run(2), run(3), run(4)] }
    expect(shotEntriesOf(kase)).toEqual([1, 2, 3].map((n) => ({ url: run(n).url, path: run(n).path })))
    expect(shotEntriesOf({})).toEqual([])
  })
})
