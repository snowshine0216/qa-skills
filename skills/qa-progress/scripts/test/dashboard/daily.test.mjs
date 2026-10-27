import { it, expect } from 'vitest'
import { mkdtempSync, realpathSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeDailyReport } from '../../lib/daily/report.mjs'
it('daily package exposes the shared known-item renderer with source-safe local evidence behavior', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'review-daily-')))
  try {
    const report = { schema: 'qa-progress-daily/v1', runId: 'fixture', window: { start: '2026-10-25', end: '2026-10-26' },
      streams: ['rtt', 'rca', 'script-fix', 'feature-testing'].map(id => ({ id })), items: [] }
    await writeDailyReport({ report, reportDir: root })
    expect(readFileSync(join(root, 'index.html'), 'utf8')).toContain('daily-known-items.js')
    expect(readFileSync(join(root, 'assets/review-render.js'), 'utf8')).toBe(readFileSync(new URL('../../lib/dashboard/assets/render.js', import.meta.url), 'utf8'))
  } finally { rmSync(root, { recursive: true, force: true }) }
})
