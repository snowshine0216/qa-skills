import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { JSDOM } from 'jsdom'
import { afterEach, expect, test } from 'vitest'
import { writeDailyReport } from '../../lib/daily/report.mjs'
import { syntheticDailyReport } from './fixtures/report.mjs'

const directories = []
afterEach(async () => Promise.all(directories.splice(0).map(directory => rm(directory, { recursive: true, force: true }))))
async function render(report) {
  const reportDir = await mkdtemp(path.join(tmpdir(), 'qa-progress-daily-times-'))
  directories.push(reportDir)
  const result = await writeDailyReport({ report, reportDir })
  const html = await readFile(result.htmlPath, 'utf8')
  const script = await readFile(result.assetPaths[1], 'utf8')
  const dom = new JSDOM(html, { runScripts: 'outside-only' })
  dom.window.eval(script)
  return { dom, document: dom.window.document }
}

test('shows exact nonzero milliseconds at both window bounds and detail times', async () => {
  const streams = syntheticDailyReport().streams.map(stream => stream.id === 'rtt'
    ? { ...stream, details: stream.details.map((detail, index) => index === 0 ? { ...detail, time: '2026-10-25T09:00:00.123Z' } : detail) }
    : stream)
  const report = syntheticDailyReport({
    window: { start: '2026-10-24T10:00:00.500Z', end: '2026-10-25T10:00:00.500Z', bounds: '[start,end)', timeZone: 'Asia/Shanghai' },
    streams,
  })
  const { dom, document } = await render(report)
  try {
    expect(document.querySelector('.win').textContent).toContain('2026-10-24 18:00:00.500 UTC+8 → 2026-10-25 18:00:00.500 UTC+8')
    expect(document.querySelector('.items tbody tr:first-child td:first-child').textContent).toBe('2026-10-25 17:00:00.123 UTC+8')
  } finally { dom.window.close() }
})

test('shows the actual generated time for late reports and omits it for on-time reports', async () => {
  const late = syntheticDailyReport({ late: true, scheduledAt: '2026-10-25T09:00:00.000Z', generatedAt: '2026-10-25T10:00:00.500Z' })
  const lateRendered = await render(late)
  try {
    expect(lateRendered.document.querySelector('.report-status').textContent).toContain('Late, as of 2026-10-25 18:00:00.500 UTC+8')
  } finally { lateRendered.dom.window.close() }

  const onTimeRendered = await render(syntheticDailyReport({ late: false }))
  try {
    expect(onTimeRendered.document.querySelector('.report-status').textContent).not.toContain('Late, as of')
  } finally { onTimeRendered.dom.window.close() }
})
