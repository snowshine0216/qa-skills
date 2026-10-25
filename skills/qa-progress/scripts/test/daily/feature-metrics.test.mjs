import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { expect, test } from 'vitest'
import { request, space } from './fixtures/space.mjs'
import { dailyProcess } from './fixtures/cli.mjs'
import { NOW, START, featureRun, invalidSummary, tempTree, snapshot } from './fixtures/feature.mjs'
const input = () => request({ now: NOW, sources: [{ sourceId: 'qa-plans' }] })
const collect = (s, root, runId = 'daily-fixture') => dailyProcess(s, { ...input(), runId }, { schema: 'qa-progress-source-package/v1' }, { QA_PLANS_ROOT: root })
const feature = report => report.streams.find(stream => stream.id === 'feature-testing')
test('public daily CLI uses actual Summary TC counts and separate in-progress RUNs with verdict quality', () => {
  const s = space(), tree = tempTree()
  let dom
  try {
    featureRun(tree.root)
    const before = snapshot(tree.root)
    const { report, result } = collect(s, tree.root)
    expect(feature(report)).toMatchObject({ state: 'complete', unit: 'TC', handled: 12, succeeded: 9, failed: 2,
      blocked: 1, inProgress: 1, inProgressUnit: 'runs' })
    expect(feature(report).quality).toContain('1 true / 1 false / 2 awaiting')
    expect(feature(report).quality).not.toContain('run outcome')
    expect(snapshot(tree.root)).toEqual(before)
    dom = new JSDOM(readFileSync(result.paths.htmlPath, 'utf8'), { runScripts: 'outside-only' })
    dom.window.eval(readFileSync(new URL('../../lib/daily/assets/daily-report.js', import.meta.url), 'utf8'))
    const row = dom.window.document.querySelectorAll('.streams tr.row')[3]
    expect(row.querySelector('.stream-toggle').textContent).toContain('TC')
    expect(row.querySelector('td:nth-child(2)').textContent).toContain('12')
    expect(row.querySelector('td:nth-child(2)').textContent).toContain('Runs in progress: 1')
    expect(row.querySelector('td:nth-child(3)').textContent).toBe('9 (75%)')
    expect(row.querySelector('td:nth-child(4)').textContent).toBe('2')
    expect(row.querySelector('td:nth-child(5)').textContent).toBe('1')
    row.querySelector('.stream-toggle').click()
    expect(row.querySelector('.stream-toggle').textContent).toContain('TC')
  } finally { dom?.window.close(); tree.dispose(); s.cleanup() }
})
test('false-alarm candidates keep their reason in details without changing TC or awaiting totals', () => {
  const s = space(), tree = tempTree()
  let dom
  try {
    featureRun(tree.root, { candidates: [['real', 'synthetic reproduced defect', 'SYN-9'],
      ['false-alarm', 'env: <img src=x onerror=alert(1)>'], ['', ''], ['needs-info', 'synthetic reproduction pending']] })
    const { report, result } = collect(s, tree.root)
    const stream = feature(report)
    expect(stream).toMatchObject({ handled: 12, succeeded: 9, failed: 2, blocked: 1,
      quality: expect.stringContaining('1 true / 1 false / 2 awaiting') })
    expect(stream.details).toContainEqual(expect.objectContaining({
      item: expect.stringContaining('DC-2'), outcome: 'false-alarm', reason: 'env',
      note: 'env: <img src=x onerror=alert(1)>',
    }))
    expect(stream.details.filter(item => item.outcome === 'failed')).toHaveLength(1)
    dom = new JSDOM(readFileSync(result.paths.htmlPath, 'utf8'), { runScripts: 'outside-only' })
    dom.window.eval(readFileSync(new URL('../../lib/daily/assets/daily-report.js', import.meta.url), 'utf8'))
    const row = dom.window.document.querySelectorAll('.streams tr.row')[3]
    row.querySelector('.stream-toggle').click()
    const details = dom.window.document.querySelector('#detail-feature-testing .items')
    expect(details.textContent).toContain('false-alarm')
    expect(details.textContent).toContain('DC-2')
    expect(details.textContent).toContain('<img src=x onerror=alert(1)>')
    expect(details.querySelector('img')).toBeNull()
  } finally { dom?.window.close(); tree.dispose(); s.cleanup() }
})
test.each(['missing', 'malformed', 'inconsistent', 'duplicate'])('invalid %s Summary stays partial beside a valid run', variant => {
  const s = space(), tree = tempTree()
  try {
    featureRun(tree.root)
    invalidSummary(tree.root, variant)
    const { report } = collect(s, tree.root)
    expect(feature(report)).toMatchObject({ state: 'partial', handled: 12, succeeded: 9, failed: 2, blocked: 1, inProgress: 1 })
    expect(report.gaps).toContainEqual(expect.objectContaining({ sourceId: 'qa-plans', code: 'run-malformed' }))
  } finally { tree.dispose(); s.cleanup() }
})
test.each(['missing', 'malformed', 'inconsistent', 'duplicate'])('only invalid %s Summary keeps all TC totals unknown', variant => {
  const s = space(), tree = tempTree()
  try {
    invalidSummary(tree.root, variant)
    const { report } = collect(s, tree.root)
    expect(feature(report)).toMatchObject({ state: 'partial', handled: null, succeeded: null, failed: null, blocked: null })
  } finally { tree.dispose(); s.cleanup() }
})
test.each([
  ['2026-10-24T10:00:00.499Z', 0], [START, 12], ['2026-10-25T10:00:00.499Z', 12], [NOW, 0],
])('Run:start membership at %s determines TC inclusion', (start, handled) => {
  const s = space(), tree = tempTree()
  try {
    featureRun(tree.root, { start })
    const { report } = collect(s, tree.root)
    expect(feature(report)).toMatchObject({ state: 'complete', handled, succeeded: handled ? 9 : 0, failed: handled ? 2 : 0, blocked: handled ? 1 : 0 })
  } finally { tree.dispose(); s.cleanup() }
})
test('valid empty source is zero; unreadable source remains failed with unavailable TC totals', () => {
  const s = space(), tree = tempTree()
  try {
    expect(feature(collect(s, tree.root).report)).toMatchObject({ state: 'complete', handled: 0, succeeded: 0, failed: 0, blocked: 0, inProgress: 0 })
    expect(feature(collect(s, `${tree.root}/absent`, 'failed-source').report)).toMatchObject({ state: 'failed', handled: null, succeeded: null, failed: null, blocked: null })
  } finally { tree.dispose(); s.cleanup() }
})
