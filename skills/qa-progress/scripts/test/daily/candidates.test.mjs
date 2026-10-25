import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { request, space } from './fixtures/space.mjs'
const QUERY = 'repo:mstr-kiai/web-dossier is:pr label:"Test Automation" author:xuyin_mstr is:merged merged:2026-10-24..2026-10-25'
const LABEL_QUERY = '((reporter = 5c6689ca27daf22edc5dc5be AND issuetype = Defect) OR labels = xuyin_q4_2026) AND (labels IS EMPTY OR labels not in (ai-discovered, ai-filed, ai-assisted, ai-fix-confirmation, ai-escaped)) AND created >= "2026-10-24 05:56" AND created < "2026-10-25 07:56" ORDER BY created ASC'
const pr = number => ({ id: String(number), number, title: 'Synthetic PR', updated_at: '2026-10-25T09:00:00Z', pull_request: { merged_at: '2026-10-25T09:00:00Z' } })
test('daily uses PR detail merge time, creates compatible P/D candidates, and bounds provider reads', async () => {
  const s = space()
  try {
    const result = await s.cli(request({ sources: [{ sourceId: 'automation-prs' }, { sourceId: 'ai-label-candidates' }] }), {
      schema: 'qa-progress-source-package/v1', github: [{ query: QUERY, pages: [{ page: 1, response: { total_count: 2, items: [pr(1), pr(2)] } }] }],
      githubPulls: [{ number: 1, response: { merged_at: '2026-10-20T09:00:00Z', head: { ref: 'old' }, additions: 1, deletions: 1 } },
        { number: 2, response: { merged_at: '2026-10-25T09:00:00Z', head: { ref: 'fix/new' }, additions: 1, deletions: 1 } }],
      search: [{ jql: LABEL_QUERY, pages: [{ token: null, response: { issues: [
        { id: '3', key: 'SYN-3', fields: { created: '2026-10-25T09:00:00Z', issuetype: { name: 'Defect' }, labels: [] } },
        { id: '4', key: 'SYN-4', fields: { created: '2026-10-20T09:00:00Z', issuetype: { name: 'Defect' }, labels: [] } },
      ] } }] }],
    })
    expect(result.exitCode).toBe(0)
    const report = JSON.parse(readFileSync(result.paths.reportPath))
    expect(report.confirmation.items.map(item => item.itemNo)).toEqual(['P1', 'D1'])
    expect(report.confirmation.items[0]).toMatchObject({ number: 2, mergedAt: '2026-10-25T09:00:00Z' })
    expect(report.confirmation.items[1]).toMatchObject({ issueKey: 'SYN-3' })
    expect(report.provenance.length).toBeGreaterThan(0)
    expect(report.streams.find(stream => stream.id === 'script-fix').handled).toBeNull()
  } finally { s.cleanup() }
})
