import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { JSDOM } from 'jsdom'
import { afterEach, expect, test } from 'vitest'
import { writeDailyReport } from '../../lib/daily/report.mjs'
import { syntheticDailyReport } from './fixtures/report.mjs'

const directories = []
afterEach(async () => Promise.all(directories.splice(0).map(directory => rm(directory, { recursive: true, force: true }))))
const reportDirectory = async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'qa-progress-daily-report-'))
  directories.push(directory)
  return directory
}
function assertSafeSerialization(html, script) {
  expect(html).not.toContain('<img src=x onerror=alert(1)>')
  expect(html).toContain('\\u003cimg')
  expect(script).toContain('textContent')
  expect(script).toContain('none in the last 24 hours')
  expect(script).toContain('unavailable')
  expect(script).toContain('Weekly')
  expect(script).toContain('RCA funnel')
  expect(script).toContain('Sources and gaps')
  expect(script).not.toContain('innerHTML')
}
function assertOverview(document) {
  expect(document.querySelectorAll('.streams tbody > tr.row')).toHaveLength(4)
  expect(document.querySelector('.streams').textContent).toContain('none in the last 24 hours')
  expect(document.querySelectorAll('.streams tbody > tr.row')[2].querySelector('td:nth-child(2)').textContent).toContain('0 observed')
  expect(document.querySelector('.streams').textContent).not.toContain('In progress unavailable')
  expect(document.querySelector('.streams').textContent).not.toContain('In progress: 0')
  expect(document.querySelector('.streams').textContent).toContain('In progress: 1')
  expect(document.querySelector('.state-failed')).not.toBeNull()
  expect(document.querySelector('.streams').textContent).not.toContain('[object HTMLSpanElement]')
  expect(document.querySelectorAll('.stream-state .state')).toHaveLength(4)
}
function assertWindowAndMetrics(document) {
  expect(document.querySelector('.win').textContent).toBe('Daily window: 2026-10-24 18:00:00 UTC+8 → 2026-10-25 18:00:00 UTC+8 · Asia/Shanghai')
  expect(document.querySelector('.win').textContent).not.toContain('[start, end)')
  expect([...document.querySelectorAll('.tabs button')].slice(1).every(button => button.disabled)).toBe(true)
  const rows = document.querySelectorAll('.streams tbody > tr.row')
  expect(rows[3].querySelector('td:nth-child(3)').textContent).toBe('0')
  expect(rows[3].querySelector('td:nth-child(3)').textContent).not.toContain('%')
  expect(rows[0].querySelector('td:nth-child(3)').textContent).toBe('1 (25%)')
  const metrics = rows[1].querySelectorAll('td:nth-child(n+2):nth-child(-n+5)')
  expect([...metrics].map(cell => cell.textContent)).toEqual(['—', '—', '—', '—'])
  metrics.forEach(cell => expect(cell.querySelector('[aria-label="Unavailable"][title="Unavailable"]')).not.toBeNull())
}
function assertSourceDetails(document) {
  expect(document.querySelector('.source-list').textContent).toContain('Synthetic source-level gap')
  expect(document.querySelector('.gap-list').textContent).toContain('Synthetic fixture has no source data')
  expect(document.querySelector('.gap-list').textContent).toContain('sha256:source-fixture')
  expect(document.querySelector('.items').textContent).toContain('<img src=x onerror=alert(1)>')
  expect(document.querySelector('.items').textContent).toContain('SYNTHETIC-3')
  expect(document.querySelector('.items').textContent).toContain('blocked')
  expect(document.querySelector('#detail-rtt .items tbody').children).toHaveLength(2)
  expect(document.querySelector('.items').textContent).not.toContain('This detail is not expanded')
  expect(document.querySelector('img')).toBeNull()
}

test('writes local Layout A assets and reports the staged paths', async () => {
  const reportDir = await reportDirectory()
  const result = await writeDailyReport({ report: syntheticDailyReport(), reportDir })
  const html = await readFile(result.htmlPath, 'utf8')
  const assets = await Promise.all(result.assetPaths.map(asset => readFile(asset, 'utf8')))

  expect(result.htmlPath).toBe(path.join(reportDir, 'index.html'))
  expect(result.assetPaths.map(assetPath => path.basename(assetPath))).toEqual(['daily-report.css', 'daily-report.js', 'daily-known-items.js', 'daily-known-items.css', 'review-render.js'])
  expect(html).toContain('data-schema="qa-progress-daily/v1"')
  expect(html).toContain('assets/daily-report.css')
  expect(html).toContain('assets/daily-report.js')
  expect(html).toContain('application/json')
  expect(html).toContain('<link rel="icon" href="data:,">')
  expect(html).not.toContain('type="module"')
  expect(assets.join('\n')).toContain('Asia/Shanghai')
  expect(assets[0]).toContain('.details-scroll')
  expect(assets[0]).toContain('overflow-x: auto')
  expect(assets[0]).toContain('table-layout: fixed')
  expect(assets[0]).toContain('.streams td:nth-child(5)')
  expect(assets[0]).toContain('white-space: nowrap')
  expect(assets[0]).not.toContain('.streams th, .streams td { overflow-wrap: anywhere; }')
  expect(assets[0]).toContain('.items td { overflow-wrap: anywhere; }')
})

test('serializes hostile source strings as inert data and renders all honest states', async () => {
  const reportDir = await reportDirectory()
  const result = await writeDailyReport({ report: syntheticDailyReport(), reportDir })
  const html = await readFile(result.htmlPath, 'utf8')
  const script = await readFile(result.assetPaths[1], 'utf8')

  assertSafeSerialization(html, script)
  const dom = new JSDOM(html, { runScripts: 'outside-only' })
  dom.window.eval(script)
  const { document } = dom.window
  assertOverview(document)
  assertSourceDetails(document)
  assertWindowAndMetrics(document)
  const toggle = document.querySelector('.stream-toggle')
  toggle.click()
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  expect(document.querySelector('#detail-rtt').hidden).toBe(false)
  dom.window.close()
})

test('rejects reports outside the frozen daily schema before writing', async () => {
  const reportDir = await reportDirectory()
  await expect(writeDailyReport({ report: syntheticDailyReport({ schema: 'qa-progress/v1' }), reportDir }))
    .rejects.toThrow('qa-progress-daily/v1')
  await expect(readFile(path.join(reportDir, 'index.html'), 'utf8')).rejects.toThrow()
})
