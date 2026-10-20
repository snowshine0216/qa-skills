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
  ['a non-http Jenkins URL', body(block({ jenkins: ['ftp://ci.example.test/job/7/'] })), 'invalid-jenkins'],
  ['an absolute runDir', body(block({ runDir: '/Users/fixture/output/run' })), 'invalid-run-dir'],
  ['an empty jira', body(block({ jira: '' })), 'invalid-jira'],
  // Amendment R2 (2): a malformed ai-qa fence is invalid with a reason, never silently absent.
  ['an unterminated fence', body(`\`\`\`ai-qa\n${JSON.stringify({ schema: 'ai-qa/v1' })}`), 'unterminated-fence'],
  ['an indented fence', body(block().split('\n').map(line => `  ${line}`).join('\n')), 'indented-fence'],
  ['a ~~~ fence', body(block().replaceAll('```', '~~~')), 'tilde-fence'],
  ['an "ai-qa json" info string', body(block().replace('```ai-qa', '```ai-qa json')), 'invalid-info-string'],
  ['a malformed fence next to a valid block', body(block(), block().replaceAll('```', '~~~')), 'multiple-blocks'],
]

test.each(INVALID)('T13-01 %s makes the block invalid with a reason and no TC lists', (_name, text, reason) => {
  expect(parseResultsBlock(text)).toEqual({ state: 'invalid', reason })
})

// Amendment R2 (1): the guard looks for secret-shaped values, not words. Synthetic values built at run time.
const FAKE_PAT = `ghp_${'x'.repeat(36)}`
const TOKEN_LIKE = 'aB3dE5fG7hI9jK1lM3nO5pQ7rS9tU1vW3'
const SECRETS = [
  ['a password assignment', block({ runDir: 'output/run --password=fixture' }), 'fixture'],
  ['a pass: assignment', block({ tcsNotFixed: [{ id: 'TC00003_03', reason: 'login with pass: Fixture123' }] }), 'Fixture123'],
  ['a pwd= assignment', block({ jira: 'QAC-0001 pwd=Fixture123' }), 'Fixture123'],
  ['a secret assignment', block({ tcsNotFixed: [{ id: 'TC00003_03', reason: 'secret = Fixture123' }] }), 'Fixture123'],
  ['a token assignment in any case', block({ tcsNotFixed: [{ id: 'TC00003_03', reason: 'TOKEN:Fixture123' }] }), 'Fixture123'],
  ['an api_key assignment', block({ jira: 'QAC-0001 api_key=Fixture123' }), 'Fixture123'],
  ['an api-key assignment', block({ jira: 'QAC-0001 api-key: Fixture123' }), 'Fixture123'],
  ['an apikey assignment', block({ jira: 'QAC-0001 apikey=Fixture123' }), 'Fixture123'],
  ['a known key prefix (GitHub PAT)', block({ tcsNotFixed: [{ id: 'TC00003_03', reason: `used ${FAKE_PAT}` }] }), FAKE_PAT],
  ['a known key prefix (Slack)', block({ jira: `xoxb-${'1'.repeat(12)}-fixture` }), 'xoxb-'],
  ['a known key prefix (AWS)', block({ jira: `AKIA${'X'.repeat(16)}` }), 'AKIA'],
  ['a private key header', block({ jira: '-----BEGIN RSA PRIVATE KEY-----' }), 'PRIVATE KEY'],
  ['a long high-entropy token', block({ tcsNotFixed: [{ id: 'TC00003_03', reason: `cookie ${TOKEN_LIKE}` }] }), TOKEN_LIKE],
  ['a URL with userinfo', block({ jenkins: ['https://builder:hunter2@ci.example.test/job/Fixture_Job/7/'] }), 'hunter2'],
]
test.each(SECRETS)('T13-01 R2 %s makes the block invalid as "possible secret" without echoing the value', (_name, text, value) => {
  const parsed = parseResultsBlock(body(text))
  expect(parsed).toEqual({ state: 'invalid', reason: 'possible secret' })
  expect(JSON.stringify(parsed)).not.toContain(value)
})

const NOT_SECRETS = [
  ['a TC id containing Token', { tcsFixed: ['TokenRefresh_01'] }],
  ['a long, word-built TC id', { tcsFixed: ['TokenRefresh_01_LoginTokensExpireAfterIdle_Long'] }],
  ['a reason mentioning tokens', { tcsNotFixed: [{ id: 'TC00003_03', reason: 'login tokens expire' }] }],
  ['a reason mentioning password and secret as words', { tcsNotFixed: [{ id: 'TC00003_03', reason: 'password reset page; secret menu hidden' }] }],
  ['a commit SHA in a reason', { tcsNotFixed: [{ id: 'TC00003_03', reason: 'fixed by 1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b' }] }],
  ['a dashed key-like word', { jira: 'QAC-0001 risk-assessment-with-a-long-name' }],
  ['a long run-scoped runDir', { runDir: 'output/qa-browser-test/QAC-1234/runs/2026-10-19T09-30-00Z/A1B2' }],
  ['a long word-built job name', { jenkins: ['https://ci.example.test/job/Web_Dossier_Regression_Nightly_Grid01/7/'] }],
]
test.each(NOT_SECRETS)('T13-01 R2 %s is not a secret: the block stays valid', (_name, overrides) => {
  expect(parseResultsBlock(body(block(overrides)))).toMatchObject({ state: 'valid' })
})

// Amendment R2 (3): a block quoted inside a fence of four or more backticks is an example, not the block.
test.each([
  ['a ````md quote', body(`\`\`\`\`md\n${block()}\n\`\`\`\``), { state: 'absent' }],
  ['a ````` quote', body(`\`\`\`\`\`\n${block()}\n\`\`\`\`\``), { state: 'absent' }],
  ['an unterminated ```` quote', body(`\`\`\`\`md\n${block()}`), { state: 'absent' }],
  ['a quote before the real block', body(`\`\`\`\`md\n${block({ kind: 'new-automation' })}\n\`\`\`\``, block()), { state: 'valid', kind: 'ai-fix' }],
])('T13-01 R2 an ai-qa block inside %s is ignored', (_name, text, expected) => {
  expect(parseResultsBlock(text)).toMatchObject(expected)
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
