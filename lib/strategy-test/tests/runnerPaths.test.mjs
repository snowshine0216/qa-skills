// lib/strategy-test/tests/runnerPaths.test.mjs
import { describe, it, expect } from 'vitest'
import {
  validateRunId,
  resolveRunDir,
  validateDestinationFragment,
  resolveDestinationPath,
} from '../runnerPaths.mjs'

describe('validateRunId', () => {
  it('trims and returns a valid id', () => {
    expect(validateRunId('  attribute-qualification-prompt  ')).toBe('attribute-qualification-prompt')
  })

  it.each([
    ['empty', '', 'INVALID_RUN_ID'],
    ['whitespace only', '   ', 'INVALID_RUN_ID'],
    ['too long', 'x'.repeat(121), 'INVALID_RUN_ID'],
    ['contains slash', 'foo/bar', 'INVALID_RUN_ID'],
    ['contains backslash', 'foo\\bar', 'INVALID_RUN_ID'],
    ['contains dotdot', 'foo..bar', 'INVALID_RUN_ID'],
    ['contains control char', 'foo\x07bar', 'INVALID_RUN_ID'],
    ['absolute path', '/foo', 'INVALID_RUN_ID'],
  ])('rejects %s', (_label, input, expectedCode) => {
    expect(() => validateRunId(input)).toThrow(expect.objectContaining({ code: expectedCode }))
  })
})

describe('resolveRunDir', () => {
  it('defaults to output/strategy-test/runs/<id>', () => {
    expect(resolveRunDir({ runId: 'abc' })).toBe('output/strategy-test/runs/abc')
  })

  it('honors runsRoot', () => {
    expect(resolveRunDir({ runId: 'abc', runsRoot: '/tmp/runs' })).toBe('/tmp/runs/abc')
  })
})

describe('validateDestinationFragment', () => {
  it('accepts a normal relative markdown fragment', () => {
    expect(validateDestinationFragment('domain-skills/bi-web/prompt-editor.md'))
      .toBe('domain-skills/bi-web/prompt-editor.md')
  })

  it.each([
    ['empty', '', 'INVALID_DESTINATION'],
    ['not markdown', 'foo.txt', 'INVALID_DESTINATION'],
    ['absolute', '/foo.md', 'INVALID_DESTINATION'],
    ['dotdot component', 'foo/../bar.md', 'INVALID_DESTINATION'],
    ['backslash', 'foo\\bar.md', 'INVALID_DESTINATION'],
  ])('rejects %s', (_label, input, expectedCode) => {
    expect(() => validateDestinationFragment(input)).toThrow(expect.objectContaining({ code: expectedCode }))
  })
})

describe('resolveDestinationPath', () => {
  it('prefixes with skills/strategy-test/', () => {
    expect(resolveDestinationPath('domain-skills/bi-web/prompt-editor.md'))
      .toBe('skills/strategy-test/domain-skills/bi-web/prompt-editor.md')
  })
})
