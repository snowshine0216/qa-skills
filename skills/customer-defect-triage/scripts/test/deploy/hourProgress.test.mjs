import { expect, it } from 'vitest'
import { fixture, bundle, change, comment, snapshot, http, ENTRY } from './hourLifecycle.fixtures.mjs'

it.each(['BCVE', 'BCFR', 'BI'])('preserves %s acknowledgement/cosmetic clocks while genuine and mixed human progress recovers', async project => {
  const nonProgress = ['Acknowledged; still waiting, no progress.', 'Thanks for the update.',
    'Thank you for the update!', 'Noted, still waiting for the customer.', '收到，暂无进展。',
    '已收到，仍在等待客户反馈。', '感谢更新，暂无新进展。', 'Thanks.', 'Acknowledged.',
    '  Thanks   for the update ！ ', 'Still waiting for customer feedback.', 'Formatting only; corrected typo in title.',
    '仅修改标题格式，无实质更新。']
  const progress = ['Reproduced the crash on build 26.10; attached reproduction steps.',
    'Acknowledged; still waiting, no progress. Identified the root cause in the folder cache.',
    'Thanks for the update; reproduced the issue and attached logs.', '收到，已复现问题并附上日志。',
    'Please confirm which release contains the fix.']
  const texts = [...nonProgress, ...progress]
  const sources = texts.map((text, i) => bundle(`${project}-${i + 1}`, { updated: ENTRY }, [comment(text)]))
  change(sources[10], ENTRY, [{ field: 'summary', fromString: 'Old', toString: 'Cosmetic title' }], { summary: 'Cosmetic title' })
  const h = await fixture(sources)
  const result = await h.refresh()
  expect(result.projection.rows.every(row => row.inTriage && row.processedBy.length === 0)).toBe(true)
  expect(Object.fromEntries(result.projection.rows.map(row => [row.issueKey, row.lastMeaningfulProgressAt]))).toEqual(
    Object.fromEntries(texts.map((_, i) => [`${project}-${i + 1}`,
      i < nonProgress.length ? '2026-10-01T00:00:00.000Z' : ENTRY])))
  const saved = await snapshot(h, result)
  expect(saved.noProgress.rows.map(row => row.issueKey).sort()).toEqual(
    nonProgress.map((_, i) => `${project}-${i + 1}`).sort())
  const card = JSON.stringify(h.posted.at(-1))
  expect(card).toContain(`Open all ${nonProgress.length} no-progress issues`)
  expect(card).not.toMatch(/<at>|msteams|Mentions/)
  const base = await http(h, result.projection)
  const body = await fetch(`${base}/api/triage?view=no-progress&responsibleQe=unassigned&snapshot=${saved.id}`).then(r => r.json())
  expect(body.totalCount).toBe(nonProgress.length)
  expect(body.rows.map(row => row.issueKey)).toEqual(saved.noProgress.rows.map(row => row.issueKey))
  const live = await fetch(`${base}/api/triage`).then(r => r.json())
  expect(live.summaries['No progress ≥14 days'].count).toBe(nonProgress.length)
})
