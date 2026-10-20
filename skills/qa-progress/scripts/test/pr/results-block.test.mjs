import { expect, test } from 'vitest'
import { parseResultsBlock } from '../../lib/pr/results-block.mjs'

// T13-01 spec (a): the `ai-qa/v1` results block written into a PR body. Synthetic TC ids only.
const fence = json => `\`\`\`ai-qa\n${json}\n\`\`\``
const block = (overrides = {}) => fence(JSON.stringify({ schema: 'ai-qa/v1', kind: 'ai-fix', jira: 'QAC-0001',
  tcsFixed: ['TC00001_01', 'TC00002_02'], tcsNotFixed: [{ id: 'TC00003_03', reason: 'product defect QAC-0002' }],
  jenkins: ['https://ci.example.test/job/Fixture_Job/7/'], runDir: 'output/qa-wdio-fix-jobs/Fixture_Job-20261019',
  ...overrides }))
const body = (...parts) => ['## Summary', 'Synthetic fixture PR body.', ...parts, 'Footer.'].join('\n\n')

test('T13-01 a valid block gives its kind, de-duplicated TC lists and optional fields', () => {
  expect(parseResultsBlock(body(block()))).toEqual({ state: 'valid', kind: 'ai-fix', jira: 'QAC-0001',
    tcsFixed: ['TC00001_01', 'TC00002_02'], tcsNotFixed: [{ id: 'TC00003_03', reason: 'product defect QAC-0002' }],
    jenkins: ['https://ci.example.test/job/Fixture_Job/7/'], runDir: 'output/qa-wdio-fix-jobs/Fixture_Job-20261019' })
  expect(parseResultsBlock(body(fence('{"schema":"ai-qa/v1","kind":"new-automation","tcsFixed":[],"tcsNotFixed":[]}'))))
    .toEqual({ state: 'valid', kind: 'new-automation', tcsFixed: [], tcsNotFixed: [] })
})

test('T13-01 a duplicate TC within one list is de-duplicated, keeping the first entry', () => {
  const parsed = parseResultsBlock(body(block({ tcsFixed: ['TC00001_01', 'TC00001_01', 'TC00002_02'],
    tcsNotFixed: [{ id: 'TC00003_03', reason: 'first' }, { id: 'TC00003_03', reason: 'second' }] })))
  expect(parsed).toMatchObject({ state: 'valid', tcsFixed: ['TC00001_01', 'TC00002_02'],
    tcsNotFixed: [{ id: 'TC00003_03', reason: 'first' }] })
})

const INVALID = [
  ['two blocks', body(block(), block()), 'multiple-blocks'],
  ['bad JSON', body(fence('{"schema":"ai-qa/v1",')), 'invalid-json'],
  ['JSON that is not an object', body(fence('["TC00001_01"]')), 'invalid-json'],
  ['an unknown key', body(block({ humanAssisted: true })), 'unknown-key'],
  ['an unknown key in a not-fixed entry', body(block({ tcsNotFixed: [{ id: 'TC00003_03', reason: 'r', owner: 'x' }] })), 'unknown-key'],
  ['a wrong schema', body(block({ schema: 'ai-qa/v2' })), 'invalid-schema'],
  ['a missing schema', body(fence('{"kind":"ai-fix","tcsFixed":[],"tcsNotFixed":[]}')), 'invalid-schema'],
  ['a wrong kind', body(block({ kind: 'other' })), 'invalid-kind'],
  ['a missing tcsFixed', body(fence('{"schema":"ai-qa/v1","kind":"ai-fix","tcsNotFixed":[]}')), 'invalid-tcs'],
  ['a not-fixed entry without a reason', body(block({ tcsNotFixed: [{ id: 'TC00003_03' }] })), 'invalid-tcs'],
  ['a TC id outside the pattern', body(block({ tcsFixed: ['TC 1'] })), 'invalid-tc-id'],
  ['a TC id that is too short', body(block({ tcsFixed: ['T1'] })), 'invalid-tc-id'],
  ['a TC in both lists', body(block({ tcsFixed: ['TC00003_03'] })), 'tc-in-both-lists'],
  ['a URL with userinfo', body(block({ jenkins: ['https://builder:hunter2@ci.example.test/job/Fixture_Job/7/'] })), 'credential-like-value'],
  ['a value containing password', body(block({ runDir: 'output/run --password=fixture' })), 'credential-like-value'],
  ['a value containing token (any case)', body(block({ tcsNotFixed: [{ id: 'TC00003_03', reason: 'expired Token' }] })), 'credential-like-value'],
  ['a value containing secret', body(block({ jira: 'secret-QAC' })), 'credential-like-value'],
  ['a non-http Jenkins URL', body(block({ jenkins: ['ftp://ci.example.test/job/7/'] })), 'invalid-jenkins'],
  ['an absolute runDir', body(block({ runDir: '/Users/fixture/output/run' })), 'invalid-run-dir'],
  ['an empty jira', body(block({ jira: '' })), 'invalid-jira'],
]

test.each(INVALID)('T13-01 %s makes the block invalid with a reason and no TC lists', (_name, text, reason) => {
  expect(parseResultsBlock(text)).toEqual({ state: 'invalid', reason })
})

test('T13-01 a body without an ai-qa block, or with only another fenced block, is absent', () => {
  for (const text of [body(), '', null, undefined, body('```json\n{"schema":"ai-qa/v1"}\n```'), body('`ai-qa` mentioned inline')]) {
    expect(parseResultsBlock(text)).toEqual({ state: 'absent' })
  }
})

test('T13-01 the block is found with CRLF line ends and an indented-free fence anywhere in the body', () => {
  const crlf = body(block()).replaceAll('\n', '\r\n')
  expect(parseResultsBlock(crlf)).toMatchObject({ state: 'valid', kind: 'ai-fix' })
})
