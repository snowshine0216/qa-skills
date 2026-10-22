import { expect, it } from 'vitest'
import { comment } from './hourLifecycle.fixtures.mjs'
import { adfComment, paragraph, textNode, refreshEvidence,
  acknowledgementVariants, progressVariants } from './hourAcknowledgementFormatting.fixtures.mjs'

it('keeps the original bold acknowledgement equivalent to unformatted text through refresh, reminder and HTTP detail', async () => {
  const plain = await refreshEvidence('BCVE', comment('Thanks for the update.'))
  const formatted = await refreshEvidence('BCVE', adfComment(paragraph(
    textNode('Thanks', [{ type: 'strong' }]), textNode(' for the update.'),
  )))
  expect(formatted.noProgress).toEqual(plain.noProgress)
  expect(formatted.payload).toBe(plain.payload)
})

it.each(['BCVE', 'BCFR', 'BI'].flatMap(project => acknowledgementVariants.map(variant => [project, ...variant])))(
  'keeps %s %s acknowledgements equivalent in lifecycle, counts, snapshot and reminder payload',
  async (project, _name, source, plainText) => {
    const plain = await refreshEvidence(project, comment(plainText))
    const formatted = await refreshEvidence(project, source)
    expect(formatted.noProgress).toEqual(plain.noProgress)
    expect(formatted.payload).toBe(plain.payload)
  })

it.each(['BCVE', 'BCFR', 'BI'].flatMap(project => progressVariants.map(variant => [project, ...variant])))(
  'retains %s %s as meaningful progress through refresh and pinned HTTP detail',
  async (project, _name, source) => { await refreshEvidence(project, source, true) })

it('preserves the existing display extraction despite classification concatenating mid-word nodes', async () => {
  const evidence = await refreshEvidence('BCVE', adfComment(paragraph(
    textNode('Tha', [{ type: 'strong' }]), textNode('nks for the update.'),
  )))
  expect(evidence.row.latestComment.excerpt).toBe('Tha nks for the update.')
})
