import { expect, it } from 'vitest'
import { isExplicitNonProgressComment } from '../../lib/lifecycle/commentPurpose.mjs'

it.each([
  ['plain body', { body: 'Thanks for the update.' }],
  ['bodyText', { bodyText: 'Thanks for the update.' }],
  ['excerpt', { excerpt: 'Thanks for the update.' }],
  ['bodyText priority', { bodyText: 'Noted.', excerpt: 'Reproduced the issue.', body: 'Attached logs.' }],
  ['excerpt priority', { excerpt: 'Noted.', body: 'Attached logs.' }],
  ['plain paragraphs', { body: 'Thanks\r\nNoted' }],
])('retains acknowledgement compatibility without raw ADF: %s', (_name, source) => {
  expect(isExplicitNonProgressComment(source)).toBe(true)
})

it.each([
  ['mixed plain body', { body: 'Thanks. Reproduced the issue.' }],
  ['mixed bodyText', { bodyText: 'Thanks. Attached logs.' }],
  ['unknown excerpt', { excerpt: 'Review approved.' }],
  ['plain paragraph fragments', { body: 'Thanks\nfor the update.' }],
  ['bodyText paragraph fragments', { bodyText: 'Thanks\r\nfor the update.', excerpt: 'Noted.' }],
  ['empty bodyText priority', { bodyText: '', excerpt: 'Thanks.' }],
  ['missing text', {}],
  ['empty raw body over hints', { body: { type: 'doc', content: [] }, bodyText: 'Thanks.' }],
  ['malformed raw body over hints', { body: { type: 'doc', content: [null] }, excerpt: 'Thanks.' }],
])('retains progress for mixed, unknown or incomplete content: %s', (_name, source) => {
  expect(isExplicitNonProgressComment(source)).toBe(false)
})
