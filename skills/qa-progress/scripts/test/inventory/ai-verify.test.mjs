import { expect, test } from 'vitest'
import { definitionsFor } from '../../lib/sources/definitions.mjs'
import { projectAiVerify } from '../../lib/inventory/ai-verify.mjs'

const definition = definitionsFor([{ sourceId: 'ai-verify-blocked' }])[0]
const text = value => ({ type: 'text', text: value })
const paragraph = (...content) => ({ type: 'paragraph', content })
const issue = body => ({ id: '71009', key: 'RTT-109', fields: {
  labels: ['ai-verify-blocked'], comment: { startAt: 0, total: 1, comments: [{ body }] },
} })
const project = body => projectAiVerify({ definition, search: { issues: [issue(body)] } }).observed[0]

test.each([
  ['plain text', 'Bot run 42\nai-verify: blocked env-down — login returned 502'],
  ['two paragraphs', { type: 'doc', content: [paragraph(text('Bot run 42')),
    paragraph(text('ai-verify: blocked env-down — login returned 502'))] }],
  ['ADF hard break', { type: 'doc', content: [paragraph(text('Bot run 42'), { type: 'hardBreak' },
    text('ai-verify: blocked env-down — login returned 502'))] }],
  ['ADF code block inline runs', { type: 'doc', content: [{ type: 'codeBlock', content: [
    text('ai-verify: blocked '), text('env-down'), text(' — login returned 502'),
  ] }] }],
  ['ADF heading inline runs', { type: 'doc', content: [{ type: 'heading', content: [
    text('ai-verify: blocked '), text('env-down'), text(' — login returned 502'),
  ] }] }],
])('projects %s verification reason consistently', (_, body) => {
  expect(project(body)).toMatchObject({ outcome: 'blocked', code: 'env-down',
    note: 'login returned 502', reasonComment: 'ok' })
})

test('keeps malformed verification text unknown', () => {
  expect(project({ type: 'doc', content: [paragraph(text('Bot run 42'), { type: 'hardBreak' },
    text('ai-verify: constructor env-down — unsafe'))] })).toMatchObject({ outcome: 'blocked', code: 'unknown',
    note: '', reasonComment: 'missing' })
})

test('keeps truncated comments partial and does not trust their reason', () => {
  const truncated = issue({ type: 'doc', content: [paragraph(text('Bot run 42'), { type: 'hardBreak' },
    text('ai-verify: blocked env-down — login returned 502'))] })
  truncated.fields.comment.total = 2

  expect(projectAiVerify({ definition, search: { issues: [truncated] } })).toMatchObject({
    observed: [{ outcome: 'blocked', code: 'unknown', note: '', reasonComment: 'truncated' }],
    gaps: [{ code: 'comments-truncated', returned: 1, total: 2 }],
  })
})
