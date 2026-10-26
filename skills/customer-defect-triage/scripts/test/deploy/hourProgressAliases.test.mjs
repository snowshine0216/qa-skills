import { expect, it } from 'vitest'
import { fixture, bundle, comment, snapshot, http, ENTRY } from './hourLifecycle.fixtures.mjs'

const projects = ['BCVE', 'BCFR', 'BI']
const reported = ['谢谢。', '好的。', 'Got it.', 'Thanks for the updates.']
const aliases = ['Ack.', 'Acknowledged.', 'Noted.', 'Received.', 'Understood.', 'OK.', 'Okay.',
  'Got it.', 'Thanks.', 'Thank you.', 'Thanks for the update.', 'Thanks for the updates.',
  'Thank you for the update.', 'Thank you for the updates.', 'Thanks for updates.', 'Thank you for updates.',
  '收到。', '已收到。', '知悉。', '已知悉。', '了解。', '已了解。', '好。', '好的。', '谢谢。', '感谢。', '多谢。',
  '  GOT   IT ！ ', '　谢谢　！', 'OK; got it; thanks for the updates.', '好的，谢谢，已了解。']
const substantive = ['Reproduced the crash and attached reproduction steps.', 'Attached logs from build 26.10.',
  'Identified the root cause in the folder cache.', 'Please confirm which release contains the fix.',
  '已复现问题并附上日志。', '已定位根因，请确认修复版本。']

async function verifyRefresh(project, nonProgress, progress = []) {
  const texts = [...nonProgress, ...progress]
  const h = await fixture(texts.map((text, i) => bundle(`${project}-${i + 1}`, { updated: ENTRY }, [comment(text)])))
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
  const query = `${base}/api/triage?view=no-progress&responsibleQe=unassigned&snapshot=${saved.id}`
  const body = await fetch(query).then(response => response.json())
  expect(body.totalCount).toBe(nonProgress.length)
  expect(body.qeSections.every(section => section.expanded)).toBe(true)
  const visibleKeys = body.qeSections.flatMap(section => section.rows.map(row => row.issueKey))
  const retainedKeys = saved.noProgress.rows.map(row => row.issueKey)
  expect(new Set(visibleKeys).size).toBe(visibleKeys.length)
  expect(visibleKeys.toSorted()).toEqual(retainedKeys.toSorted())
  const live = await fetch(`${base}/api/triage`).then(response => response.json())
  expect(live.summaries['No progress ≥14 days'].count).toBe(nonProgress.length)
}

it.each(projects.flatMap(project => reported.map(text => [project, text])))(
  'keeps reported %s acknowledgement "%s" stale through actual refresh', verifyRefreshReported)

async function verifyRefreshReported(project, text) {
  await verifyRefresh(project, [text])
}

const commentParagraphs = (texts) => comment('', { body: { type: 'doc', version: 1,
  content: texts.map(text => ({ type: 'paragraph', content: [{ type: 'text', text }] })) } })

it.each(projects)('preserves %s inactivity across acknowledgement paragraphs while separate progress still advances', async project => {
  const sources = [
    bundle(`${project}-1`, { updated: ENTRY }, [commentParagraphs(['Thanks', 'Noted'])]),
    bundle(`${project}-2`, { updated: ENTRY }, [comment('Thanks; Noted.')]),
    bundle(`${project}-3`, { updated: ENTRY }, [commentParagraphs(['　谢谢　', '已收到'])]),
    bundle(`${project}-4`, { updated: ENTRY }, [comment('Thanks\r\nNoted')]),
    bundle(`${project}-5`, { updated: ENTRY }, [
      commentParagraphs(['Thanks', 'Reproduced the issue and attached logs.']),
    ]),
  ]
  const h = await fixture(sources)
  const result = await h.refresh()
  expect(Object.fromEntries(result.projection.rows.map(row => [row.issueKey, row.lastMeaningfulProgressAt]))).toEqual({
    [`${project}-1`]: '2026-10-01T00:00:00.000Z',
    [`${project}-2`]: '2026-10-01T00:00:00.000Z',
    [`${project}-3`]: '2026-10-01T00:00:00.000Z',
    [`${project}-4`]: '2026-10-01T00:00:00.000Z',
    [`${project}-5`]: ENTRY,
  })
  const saved = await snapshot(h, result)
  expect(saved.noProgress.rows.map(row => row.issueKey).sort()).toEqual([
    `${project}-1`, `${project}-2`, `${project}-3`, `${project}-4`,
  ].sort())
  expect(JSON.stringify(h.posted.at(-1))).toContain('Open all 4 no-progress issues')
  const base = await http(h, result.projection)
  const response = await fetch(`${base}/api/triage?view=no-progress&responsibleQe=unassigned&snapshot=${saved.id}`)
  expect((await response.json()).totalCount).toBe(4)
})

it.each(projects)('keeps the closed %s alias family stale and mixed/unknown clauses progressing', async project => {
  const mixed = aliases.map((alias, i) => `${alias} ${substantive[i % substantive.length]}`)
  await verifyRefresh(project, aliases, [...mixed, ...substantive,
    'LGTM.', 'Review approved.', 'The customer confirmed a different affected release.', '感谢你的帮助。'])
})
