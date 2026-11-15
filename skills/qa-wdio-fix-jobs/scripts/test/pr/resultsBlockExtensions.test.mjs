import { expect, test } from 'vitest'
import { parseResultsBlock } from '../../lib/pr/resultsBlock.mjs'

// The optional v1 extension fields qa-wdio-fix-jobs writes (added 2026-11-14, harness Milestone 2 Task 10).
// Every pre-existing field keeps its shape and meaning; a block without the extensions stays valid.
const DIGEST = `sha256:${'a'.repeat(64)}`
const REVISION = 'b'.repeat(40)
const EXTENSIONS = {
  job: 'Fixture_Job_WDIO',
  build: 409,
  approval: { approved: true, approvedAt: '2026-10-27T13:45:00+08:00', authorizationDigest: DIGEST, humanPlanSha256: DIGEST },
  assertionChanges: [{ tc: 'TC00001_01', path: 'tests/wdio/specs/fixture.spec.js', flags: ['assertion_loosened'] }],
  risky: [{ flag: 'assertion_loosened', path: 'tests/wdio/specs/fixture.spec.js', approved: true },
    { flag: 'wait_or_sleep_added', path: 'tests/wdio/pageObjects/Fixture.js', approved: false }],
  scan: { candidateRevision: REVISION, scannerVersion: 'diff-scan/2', patchDigest: DIGEST },
}
const fence = json => `\`\`\`ai-qa\n${json}\n\`\`\``
const block = (overrides = {}) => fence(JSON.stringify({ schema: 'ai-qa/v1', kind: 'ai-fix',
  tcsFixed: ['TC00001_01'], tcsNotFixed: [], ...EXTENSIONS, ...overrides }))

test('a block with every extension field is valid and echoes them unchanged', () => {
  expect(parseResultsBlock(block())).toEqual({ state: 'valid', schema: 'ai-qa/v1', kind: 'ai-fix',
    tcsFixed: ['TC00001_01'], tcsNotFixed: [], ...EXTENSIONS })
})

test('an unapproved plan needs only approval.approved', () => {
  expect(parseResultsBlock(block({ approval: { approved: false } }))).toMatchObject({ state: 'valid',
    approval: { approved: false } })
})

const INVALID = [
  ['an empty job', { job: '' }, 'invalid-job'],
  ['a non-integer build', { build: '409' }, 'invalid-build'],
  ['a zero build', { build: 0 }, 'invalid-build'],
  ['approval without approved', { approval: { approvedAt: '2026-10-27T13:45:00Z' } }, 'invalid-approval'],
  ['an unknown approval key', { approval: { approved: true, reuseDigest: DIGEST } }, 'invalid-approval'],
  ['an approvedAt that is not a time', { approval: { approved: true, approvedAt: 'yesterday' } }, 'invalid-approval'],
  ['a digest that is not sha256', { approval: { approved: true, authorizationDigest: 'md5:abc' } }, 'invalid-approval'],
  ['an assertion change with an unknown flag', { assertionChanges: [{ tc: 'TC00001_01', path: 'a.spec.js', flags: ['bogus'] }] }, 'invalid-assertion-changes'],
  ['an assertion change with an absolute path', { assertionChanges: [{ tc: 'TC00001_01', path: '/abs/a.spec.js', flags: [] }] }, 'invalid-assertion-changes'],
  ['an assertion change with a bad TC id', { assertionChanges: [{ tc: 'T 1', path: 'a.spec.js', flags: [] }] }, 'invalid-assertion-changes'],
  ['an assertion change with an extra key', { assertionChanges: [{ tc: 'TC00001_01', path: 'a.spec.js', flags: [], before: 'x' }] }, 'invalid-assertion-changes'],
  ['a risky entry without approved', { risky: [{ flag: 'test_skipped', path: 'a.spec.js' }] }, 'invalid-risky'],
  ['a risky entry with an unknown flag', { risky: [{ flag: 'bogus', path: 'a.spec.js', approved: true }] }, 'invalid-risky'],
  ['a scan with a short revision', { scan: { ...EXTENSIONS.scan, candidateRevision: 'abc' } }, 'invalid-scan'],
  ['a scan without a scanner version', { scan: { candidateRevision: REVISION, patchDigest: DIGEST } }, 'invalid-scan'],
]

test.each(INVALID)('%s makes the block invalid with a reason', (_name, overrides, reason) => {
  expect(parseResultsBlock(block(overrides))).toEqual({ state: 'invalid', reason })
})
