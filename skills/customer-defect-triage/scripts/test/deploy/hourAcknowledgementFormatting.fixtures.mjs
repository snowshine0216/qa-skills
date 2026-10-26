import { expect } from 'vitest'
import { fixture, bundle, comment, snapshot, http, ENTRY } from './hourLifecycle.fixtures.mjs'

export const textNode = (text, marks) => ({ type: 'text', text, ...(marks ? { marks } : {}) })
export const paragraph = (...content) => ({ type: 'paragraph', content })
export const adfComment = (...content) => comment('', { body: { type: 'doc', version: 1, content } })

const strong = [{ type: 'strong' }]
const em = [{ type: 'em' }]
const link = [{ type: 'link', attrs: { href: 'https://example.invalid/update' } }]
export const acknowledgementVariants = [
  ['italic', adfComment(paragraph(textNode('Thanks', em), textNode(' for the update.'))), 'Thanks for the update.'],
  ['link', adfComment(paragraph(textNode('Thanks', link), textNode(' for the update.'))), 'Thanks for the update.'],
  ['mid-word splits', adfComment(paragraph(textNode('Tha', strong), textNode('nks f', em),
    textNode('or the up', link), textNode('date.'))), 'Thanks for the update.'],
  ['Chinese splits', adfComment(paragraph(textNode('感', strong), textNode('谢更', em), textNode('新。'))), '感谢更新。'],
  ['punctuation', adfComment(paragraph(textNode('OK', strong), textNode('; got ', em),
    textNode('it', link), textNode('; thanks for the updates.'))), 'OK; got it; thanks for the updates.'],
  ['paragraphs', adfComment(paragraph(textNode('Thanks', strong)), paragraph(textNode('Noted', em))), 'Thanks\nNoted'],
  ['hard break', adfComment(paragraph(textNode('Thanks', strong), { type: 'hardBreak' },
    textNode('Noted', em))), 'Thanks\nNoted'],
  ['list blocks', adfComment({ type: 'bulletList', content: ['Thanks', 'Noted'].map(text =>
    ({ type: 'listItem', content: [paragraph(textNode(text, strong))] })) }), 'Thanks\nNoted'],
  ['bodyText shadow', { ...adfComment(paragraph(textNode('Thanks', strong), textNode(' for the update.'))),
    bodyText: 'Thanks\n for the update.' }, 'Thanks for the update.'],
  ['excerpt shadow', { ...adfComment(paragraph(textNode('Thanks', strong), textNode(' for the update.'))),
    excerpt: 'Thanks\n for the update.' }, 'Thanks for the update.'],
]

export const progressVariants = [
  ['formatted substantive', adfComment(paragraph(textNode('Reproduced', strong),
    textNode(' the issue and attached logs.')))],
  ['mixed paragraphs', adfComment(paragraph(textNode('Thanks', em)),
    paragraph(textNode('Reproduced the issue and attached logs.', link)))],
  ['word fragments in separate paragraphs', adfComment(paragraph(textNode('Than', strong)),
    paragraph(textNode('ks for the update.')))],
  ['substantive raw body behind acknowledgement hints', {
    ...adfComment(paragraph(textNode('Identified the root cause.', strong))), bodyText: 'Thanks.', excerpt: 'Noted.',
  }],
  ...[
    { type: 'emoji', attrs: { shortName: ':investigating:', text: 'Investigating' } },
    { type: 'mention', attrs: { id: 'qe-1', text: '@Investigator' } },
    { type: 'inlineCard', attrs: { url: 'https://example.invalid/investigation' } },
    { type: 'futureVisibleLeaf', attrs: { text: 'Reproduced the issue' } },
  ].map(node => [`visible ${node.type}`, adfComment(paragraph(textNode('Thanks.', strong), node))]),
  ['unknown visible block', adfComment(paragraph(textNode('Thanks.', strong)),
    { type: 'mediaSingle', content: [{ type: 'media', attrs: { id: 'reproduction', type: 'file' } }] })],
]

export async function refreshEvidence(project, source, progress = false) {
  const h = await fixture([bundle(`${project}-1`, { updated: ENTRY }, [source])])
  const result = await h.refresh()
  const row = result.projection.rows[0]
  expect(row).toMatchObject({ inTriage: true, processedBy: [],
    lastMeaningfulProgressAt: progress ? ENTRY : '2026-10-01T00:00:00.000Z' })
  const saved = await snapshot(h, result)
  const keys = progress ? [] : [`${project}-1`]
  expect(saved.noProgress.rows.map(row => row.issueKey)).toEqual(keys)
  const payload = JSON.stringify(h.posted.at(-1))
  expect(payload).toContain(`Open all ${keys.length} no-progress issues`)
  expect(payload).not.toMatch(/<at>|msteams|Mentions/)
  const base = await http(h, result.projection)
  const detail = await fetch(`${base}/api/triage?view=no-progress&responsibleQe=unassigned&snapshot=${saved.id}`)
    .then(response => response.json())
  expect(detail.totalCount).toBe(keys.length)
  expect(detail.rows.map(row => row.issueKey)).toEqual(keys)
  const live = await fetch(`${base}/api/triage`).then(response => response.json())
  expect(live.summaries['No progress ≥14 days'].count).toBe(keys.length)
  return { noProgress: saved.noProgress, payload: payload.replaceAll(saved.id, '<snapshot>'), row }
}
