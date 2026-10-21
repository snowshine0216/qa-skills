import { expect, it } from 'vitest'
import { fixture, bundle, change, comment, snapshot, http, ENTRY } from './hourLifecycle.fixtures.mjs'

it.each(['BCVE', 'BCFR', 'BI'])('preserves %s acknowledgement/cosmetic clocks while genuine and mixed human progress recovers', async project => {
  const texts = ['Acknowledged; still waiting, no progress.', 'Formatting only; corrected typo in title.',
    'Reproduced the crash on build 26.10; attached reproduction steps.',
    'Acknowledged; still waiting, no progress. Identified the root cause in the folder cache.']
  const sources = texts.map((text, i) => bundle(`${project}-${i + 1}`, { updated: ENTRY }, [comment(text)]))
  change(sources[1], ENTRY, [{ field: 'summary', fromString: 'Old', toString: 'Cosmetic title' }], { summary: 'Cosmetic title' })
  const h = await fixture(sources)
  const result = await h.refresh()
  expect(result.projection.rows.every(row => row.inTriage && row.processedBy.length === 0)).toBe(true)
  expect(result.projection.rows.map(row => row.lastMeaningfulProgressAt)).toEqual([
    '2026-10-01T00:00:00.000Z', '2026-10-01T00:00:00.000Z', ENTRY, ENTRY,
  ])
  const saved = await snapshot(h, result)
  expect(saved.noProgress.rows.map(row => row.issueKey)).toEqual([`${project}-1`, `${project}-2`])
  const card = JSON.stringify(h.posted.at(-1))
  expect(card).toContain('Open all 2 issues')
  expect(card).not.toMatch(/<at>|msteams|Mentions/)
  const base = await http(h, result.projection)
  const body = await fetch(`${base}/api/triage?view=no-progress&responsibleQe=unassigned&snapshot=${saved.id}`).then(r => r.json())
  expect(body.totalCount).toBe(2)
  expect(body.rows.map(row => row.issueKey)).toEqual(saved.noProgress.rows.map(row => row.issueKey))
  const live = await fetch(`${base}/api/triage`).then(r => r.json())
  expect(live.summaries['No progress ≥14 days'].count).toBe(2)
})
