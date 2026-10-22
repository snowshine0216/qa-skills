import { adfComment, paragraph, textNode } from './hourAcknowledgementFormatting.fixtures.mjs'

const linebreak = { type: 'hardBreak' }
const lines = (...texts) => paragraph(...texts.flatMap((text, index) =>
  [...(index ? [linebreak] : []), textNode(text)]))

export const softAcknowledgements = [
  ['between words', adfComment(lines('Thanks', 'for the update.')), 'Thanks for the update.'],
  ['several acknowledgements', adfComment(lines('Thanks', 'Noted')), 'Thanks\nNoted'],
  ['phrase and acknowledgement', adfComment(lines('Thanks', 'for the update.', 'Noted')),
    'Thanks for the update.\nNoted'],
  ['independent paragraphs', adfComment(lines('Thanks', 'for the update.'), lines('Got', 'it.')),
    'Thanks for the update.\nGot it.'],
]

export const linebreakProgress = [
  ['separate paragraph fragments', adfComment(paragraph(textNode('Thanks')),
    paragraph(textNode('for the update.')))],
  ['separate block fragments', adfComment(paragraph(textNode('Thanks')),
    { type: 'heading', content: [textNode('for the update.')] })],
  ['mixed substantive lines', adfComment(lines('Thanks', 'Reproduced the issue and attached logs.'))],
  ['mixed substantive paragraphs', adfComment(lines('Thanks', 'for the update.'),
    paragraph(textNode('Identified the root cause.')))],
  ...['.', ',', ';', ':', '!', '?', '。', '，'].map(punctuation =>
    [`punctuation ${punctuation}`, adfComment(lines(`Thanks${punctuation}`, 'for the update.'))]),
  ['unsupported visible node', adfComment(paragraph(textNode('Thanks'), linebreak,
    textNode('for the update.'), { type: 'futureVisibleLeaf', attrs: { text: 'Investigating' } }))],
]
