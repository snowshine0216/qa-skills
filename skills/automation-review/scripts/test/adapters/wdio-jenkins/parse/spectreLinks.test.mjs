import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { latestShots, matchSpectre, parseSpectreLinks } from '../../../../lib/adapters/wdio-jenkins/parse/spectreLinks.mjs'

const fixture = (name) =>
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', name), 'utf8')

const S = 'http://10.23.33.4:3000/projects/wdio_ci/suites'

describe('matchSpectre (one line)', () => {
  it('reads name, run URL, run id and test id from the Failed Detail sentence', () => {
    const line = `      - Failed:Screenshot "TC56748 - 600_CancelReset" doesn't match the baseline. Visit ${S}/reset-reset-from-info-window/runs/4972#test_8112087 for details.`
    expect(matchSpectre(line)).toEqual([{
      name: 'TC56748 - 600_CancelReset',
      url: `${S}/reset-reset-from-info-window/runs/4972#test_8112087`,
      runUrl: `${S}/reset-reset-from-info-window/runs/4972`,
      runId: 4972,
      testId: 8112087,
    }])
  })

  it.each([
    ['escaped quotes', `Screenshot \\"TC1 - a\\" doesn't match the baseline. Visit ${S}/s/runs/7#test_9 for details.`],
    ['no "for details"', `Screenshot "TC1 - a" doesn't match the baseline. Visit ${S}/s/runs/7#test_9`],
    ['a [Screenshot] prefix', `  [Screenshot] Screenshot "TC1 - a" doesn't match the baseline. Visit ${S}/s/runs/7#test_9 for details.`],
    ['the wdio_dev project', `Screenshot "TC1 - a" doesn't match the baseline. Visit http://10.23.33.4:3000/projects/wdio_dev/suites/s/runs/7#test_9 for details`],
  ])('accepts the %s variant', (_, line) => {
    expect(matchSpectre(line)).toMatchObject([{ name: 'TC1 - a', runId: 7, testId: 9 }])
  })

  it('rejects a URL cut before the test id (truncated summaries)', () => {
    expect(matchSpectre(`Screenshot "TC1 - a" doesn't match the baseline. Visit ${S}/s/runs/672#test_`)).toEqual([])
    expect(matchSpectre(`Screenshot "TC1 - a" doesn't match the baseline. Visit ${S}/s/runs`)).toEqual([])
  })
})

describe('parseSpectreLinks on Reset #72 (two screenshots, four attempts)', () => {
  const links = parseSpectreLinks(fixture('reset-72.console.txt'))

  it('attributes every link to the enclosing Failed Detail TC with its attempt and console line', () => {
    expect(links).toHaveLength(8)
    expect(links[0]).toEqual({
      tcId: 'TC56748', attempt: 1, name: 'TC56748 - 600_CancelReset',
      url: `${S}/reset-reset-from-info-window/runs/4972#test_8112087`,
      runUrl: `${S}/reset-reset-from-info-window/runs/4972`, runId: 4972, testId: 8112087, line: 28,
    })
    expect(links.map((l) => [l.attempt, l.runId, l.testId])).toEqual([
      [1, 4972, 8112087], [1, 4972, 8112108], [2, 4973, 8112168], [2, 4973, 8112173],
      [3, 4974, 8112252], [3, 4974, 8112260], [4, 4975, 8112343], [4, 4975, 8112348],
    ])
  })

  it('latestShots keeps, per screenshot name, the link of the last attempt', () => {
    const shots = latestShots(links)
    expect(shots.get('TC56748').map((l) => [l.name, l.runId, l.testId])).toEqual([
      ['TC56748 - 600_CancelReset', 4975, 8112343],
      ['TC56748 - 400_ClickReset', 4975, 8112348],
    ])
  })
})

describe('parseSpectreLinks on SnapshotsBlade #781', () => {
  it('gives TC99396_1 three attempts on three runs', () => {
    const links = parseSpectreLinks(fixture('snapshotsBlade-781.console.txt'))
    expect(links.map((l) => [l.tcId, l.attempt, l.runId, l.line])).toEqual([
      ['TC99396_1', 1, 1352, 32], ['TC99396_1', 2, 1353, 37], ['TC99396_1', 3, 1354, 42],
    ])
  })
})

describe('parseSpectreLinks on live reporter lines (a crashed spec with no Failed Detail)', () => {
  const text = [
    '[0-1] 👉👇 [TC7_01] grid looks right',
    '[0-1] Error in "Suite [TC7_01] grid looks right"',
    `Screenshot "TC7_01 - grid" doesn't match the baseline. Visit ${S}/grid/runs/11#test_21 for details.`,
    '    at takeScreenshotByElement (/home/admin/jenkins/workspace/X/tests/wdio/utils/TakeScreenshot.ts:36:30)',
    '[0-1] 👉❌ [TC7_01] grid looks right',
    '[0-1] FAILED in chrome - file:///specs/regression/grid.spec.js',
  ].join('\n')

  it('attributes the sentence to the live-marker TC', () => {
    expect(parseSpectreLinks(text)).toEqual([expect.objectContaining({ tcId: 'TC7_01', attempt: 1, runId: 11, testId: 21, line: 3 })])
  })

  it('a TC already in Failed Detail is not duplicated from its live lines', () => {
    const both = parseSpectreLinks(`${text}\n${fixture('snapshotsBlade-781.console.txt')}`)
    expect(both.filter((l) => l.tcId === 'TC99396_1')).toHaveLength(3)
  })
})

describe('parseSpectreLinks without a Spectre sentence', () => {
  it('returns [] for a console without screenshots', () => {
    expect(parseSpectreLinks(fixture('derivedElements-23.console.txt'))).toEqual([])
    expect(parseSpectreLinks('')).toEqual([])
  })
})
