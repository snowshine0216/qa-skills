// ADR 0055: every approved-draft verb requires --mode approved-draft; values once each, lists repeat.
import { describe, expect, it } from 'vitest'
import { parseApprovedArgs } from '../../lib/approved/args.mjs'

const SPEC = { usage: 'x --mode approved-draft --run-dir <d>', values: ['--run-dir', '--tc'], repeat: ['--tc'], required: ['--run-dir'] }

describe('parseApprovedArgs', () => {
  it('returns camelCase options without the mode; repeatable flags collect', () => {
    expect(parseApprovedArgs(SPEC, ['--mode', 'approved-draft', '--run-dir', '/r', '--tc', 'A', '--tc', 'B'])).toEqual({ runDir: '/r', tc: ['A', 'B'] })
  })

  it('refuses a missing or other mode, a missing required flag, a repeated value, an unknown flag', () => {
    expect(() => parseApprovedArgs(SPEC, ['--run-dir', '/r'])).toThrow(/--mode approved-draft is required/)
    expect(() => parseApprovedArgs(SPEC, ['--mode', 'implement', '--run-dir', '/r'])).toThrow(/--mode approved-draft is required/)
    expect(() => parseApprovedArgs(SPEC, ['--mode', 'approved-draft'])).toThrow(/--run-dir required/)
    expect(() => parseApprovedArgs(SPEC, ['--mode', 'approved-draft', '--run-dir', '/r', '--run-dir', '/s'])).toThrow(/given twice/)
    expect(() => parseApprovedArgs(SPEC, ['--mode', 'approved-draft', '--run-dir', '/r', '--push', 'main'])).toThrow(/--push is not valid here/)
    expect(() => parseApprovedArgs(SPEC, ['--mode', 'approved-draft', '--run-dir'])).toThrow(/not valid here/)
  })
})
