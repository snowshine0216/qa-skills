import { expect, it } from 'vitest'
import { comment } from './hourLifecycle.fixtures.mjs'
import { adfComment, paragraph, textNode, refreshEvidence } from './hourAcknowledgementFormatting.fixtures.mjs'
import { softAcknowledgements, linebreakProgress } from './hourAcknowledgementLinebreak.fixtures.mjs'

it('keeps a known phrase with a soft linebreak equivalent through refresh, reminder and pinned HTTP detail', async () => {
  const plain = await refreshEvidence('BCVE', comment('Thanks for the update.'))
  const broken = await refreshEvidence('BCVE', adfComment(paragraph(
    textNode('Thanks'), { type: 'hardBreak' }, textNode(' for the update.'),
  )))
  expect(broken.noProgress).toEqual(plain.noProgress)
  expect(broken.payload).toBe(plain.payload)
})

it.each(['BCVE', 'BCFR', 'BI'].flatMap(project => softAcknowledgements.map(variant => [project, ...variant])))(
  'keeps %s %s stale through refresh, reminder and pinned HTTP detail',
  async (project, _name, source, plainText) => {
    const plain = await refreshEvidence(project, comment(plainText))
    const broken = await refreshEvidence(project, source)
    expect(broken.noProgress).toEqual(plain.noProgress)
    expect(broken.payload).toBe(plain.payload)
  })

it.each(['BCVE', 'BCFR', 'BI'].flatMap(project => linebreakProgress.map(variant => [project, ...variant])))(
  'retains %s %s as progress through refresh, reminder and pinned HTTP detail',
  async (project, _name, source) => { await refreshEvidence(project, source, true) })
