import { it, expect } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureSources } from '../../../lib/dashboard/sync/catalog.mjs'
import { readPrSource } from '../../../lib/dashboard/pr-measures/evidence.mjs'
import { ledger, github, providerRows, pull } from './fixtures.mjs'
const request = { window: { start: '2026-10-29T16:00:00Z', end: '2026-11-01T16:00:00Z' } }

it('M3: a GitHub PR read keeps the search pages and pull detail reads in its receipt timing log', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pr-log-'))), sourceRoot = join(root, 'ledger')
  await ledger(sourceRoot)
  try {
    const context = github(sourceRoot, [])
    const rows = providerRows()
    context.searchPage = Object.assign(async ({ page }) => ({ total_count: rows.length, items: page === 1 ? rows : [] }), {
      pullDetail: async number => { if (number === rows[0].number) throw Object.assign(new Error('gone'), { status: 404 }); return pull(number) } })
    const captured = captureSources(root, ['github-automation-prs'], null, context)[0]
    const { receipt } = await readPrSource({ root, captured, request, github: context })
    const paths = receipt.requestLog.map(entry => entry.path)
    expect(paths[0]).toMatch(/^search\/issues\?page=1/)
    expect(paths.filter(path => path.startsWith('pulls/'))).toHaveLength(rows.length)
    expect(receipt.requestLog.find(entry => entry.path === `pulls/${rows[0].number}`)).toMatchObject({ ok: false, status: 404 })
    expect(receipt.requestSummary).toMatchObject({ count: receipt.requestLog.length, failed: 1 })
  } finally { rmSync(root, { recursive: true, force: true }) }
})
