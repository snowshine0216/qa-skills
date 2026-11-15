import { describe, expect, it } from 'vitest'
import { parseAiQaBlock } from '../../../lib/readers/github/aiQa.mjs'
import { formatAiQaBlock } from '../../../../../qa-wdio-fix-jobs/scripts/lib/pr/buildAiQaBlock.mjs'

// One format, one parser: qa-wdio-fix-jobs writes the ai-qa/v1 block (run.sh pr-body) and owns its
// parser; the scorecard reads it through that parser. Synthetic ids only.
const payload = (overrides = {}) => ({
  schema: 'ai-qa/v1', kind: 'ai-fix', job: 'JOB_A', build: 12,
  tcsFixed: ['TC00001_01', 'TC00002_02'], tcsNotFixed: [{ id: 'TC00003_03', reason: 'product defect' }],
  assertionChanges: [{ tc: 'TC00001_01', path: 'tests/a.spec.js', flags: ['assertion_loosened'] }],
  risky: [{ flag: 'assertion_loosened', path: 'tests/a.spec.js', approved: true }, { flag: 'wait_or_sleep_added', path: 'tests/b.js', approved: false }],
  ...overrides,
})
const body = (...parts) => ['## Summary', 'Synthetic fixture PR body.', ...parts, 'Footer.'].join('\n\n')

describe('parseAiQaBlock (adapter over the qa-wdio-fix-jobs parser)', () => {
  it('reads a block written by qa-wdio-fix-jobs: TCs fixed, approved assertion changes and risky approvals', () => {
    expect(parseAiQaBlock(body(formatAiQaBlock(payload())))).toEqual({
      status: 'valid', reason: null, tcs: ['TC00001_01', 'TC00002_02'],
      approvedChanges: payload().assertionChanges,
      risky: payload().risky,
    })
  })

  it('a minimal block (original fields only) is valid with empty lists', () => {
    const minimal = { schema: 'ai-qa/v1', kind: 'ai-fix', tcsFixed: ['TC00001_01'], tcsNotFixed: [] }
    expect(parseAiQaBlock(body(formatAiQaBlock(minimal)))).toEqual({ status: 'valid', reason: null, tcs: ['TC00001_01'], approvedChanges: [], risky: [] })
  })

  it('is absent with no block or a null body', () => {
    const absent = { status: 'absent', reason: null, tcs: [], approvedChanges: [], risky: [] }
    expect(parseAiQaBlock(body())).toEqual(absent)
    expect(parseAiQaBlock(null)).toEqual(absent)
  })

  it('is invalid with the parser reason for a malformed block', () => {
    expect(parseAiQaBlock(body('```ai-qa\n{"schema":"ai-qa/v1",\n```'))).toMatchObject({ status: 'invalid', reason: 'invalid-json', tcs: [] })
    expect(parseAiQaBlock(body(formatAiQaBlock(payload({ humanAssisted: true }))))).toMatchObject({ status: 'invalid', reason: 'unknown-key' })
  })
})
