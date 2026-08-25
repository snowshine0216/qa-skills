import { describe, expect, it } from 'vitest'
import { parseFullSummaryOptions } from '../../lib/full-report/options.mjs'

const validArgs = [
  '--scenario1-run', '/tmp/scenario1',
  '--scenario2-run', '/tmp/scenario2',
  '--output-dir', '/tmp/full-summary',
]

describe('parseFullSummaryOptions', () => {
  it('accepts the three required absolute directory arguments', () => {
    expect(parseFullSummaryOptions(validArgs)).toEqual({
      scenario1Run: '/tmp/scenario1',
      scenario2Run: '/tmp/scenario2',
      outputDir: '/tmp/full-summary',
    })
  })

  it.each([
    '--scenario1-run',
    '--scenario2-run',
    '--output-dir',
  ])('rejects a missing %s argument', missingFlag => {
    const args = validArgs.filter((_, index) => {
      const flagIndex = validArgs.indexOf(missingFlag)
      return index !== flagIndex && index !== flagIndex + 1
    })

    expect(() => parseFullSummaryOptions(args)).toThrow(`${missingFlag} is required`)
  })

  it.each([
    ['--scenario1-run', 'scenario1'],
    ['--scenario2-run', 'scenario2'],
    ['--output-dir', 'full-summary'],
  ])('rejects a relative value for %s', (flag, relativePath) => {
    const args = validArgs.map((value, index) => (
      validArgs[index - 1] === flag ? relativePath : value
    ))

    expect(() => parseFullSummaryOptions(args)).toThrow(`${flag} must be an absolute path`)
  })
})
