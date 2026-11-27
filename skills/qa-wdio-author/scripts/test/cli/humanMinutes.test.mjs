// --human-minutes <n> (SPEC-author-metrics "Human effort"): the owner's minutes for the stop a resume answers.
import { describe, expect, it } from 'vitest'
import { loadAuthorConfig } from '../../lib/cli/loadConfig.mjs'
import { USAGE, UsageError, parseArgs } from '../../lib/cli/parseArgs.mjs'

const CONFIG = loadAuthorConfig()
const parse = (argv) => parseArgs(argv, CONFIG)

const usageMessage = (argv) => {
  try {
    parse(argv)
  } catch (error) {
    expect(error).toBeInstanceOf(UsageError)
    expect(error.code).toBe(1)
    return error.message
  }
  throw new Error('expected UsageError')
}

describe('parseArgs --human-minutes', () => {
  it('is listed in USAGE', () => {
    expect(USAGE).toContain('[--human-minutes <n>]')
  })

  it('is absent unless given', () => {
    expect(parse(['FEAT-1', '--resume', '--approve-plan']).humanMinutes).toBeUndefined()
  })

  it('takes a number of minutes from 0 to 1440 on a resume', () => {
    expect(parse(['FEAT-1', '--resume', '--approve-plan', '--human-minutes', '12']).humanMinutes).toBe(12)
    expect(parse(['FEAT-1', '--resume', '--human-minutes', '0']).humanMinutes).toBe(0)
    expect(parse(['FEAT-1', '--resume', '--human-minutes', '1440']).humanMinutes).toBe(1440)
    expect(parse(['FEAT-1', '--resume', '--human-minutes', '2.5']).humanMinutes).toBe(2.5)
  })

  it.each([['-1'], ['1441'], ['abc'], ['1e3'], [''], ['12m']])('refuses %j as a usage error', (value) => {
    expect(usageMessage(['FEAT-1', '--resume', '--human-minutes', value])).toMatch(/--human-minutes must be a number of minutes from 0 to 1440/)
  })

  it('requires a value', () => {
    expect(usageMessage(['FEAT-1', '--resume', '--human-minutes'])).toMatch(/--human-minutes requires a value/)
  })

  it('answers a stop, so it needs --resume', () => {
    expect(usageMessage(['FEAT-1', '--human-minutes', '5'])).toMatch(/--human-minutes answers a stop and needs --resume/)
  })
})
