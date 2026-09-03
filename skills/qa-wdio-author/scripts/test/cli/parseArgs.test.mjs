import { describe, it, expect } from 'vitest'
import { parseArgs, USAGE, UsageError } from '../../lib/cli/parseArgs.mjs'
import { loadAuthorConfig } from '../../lib/cli/loadConfig.mjs'

const U6BTX = 'https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/'
const PQ2SM = 'https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/'
const CONFIG = loadAuthorConfig()
const parse = (argv) => parseArgs(argv, CONFIG)

const throwsUsage = (argv) => {
  try {
    parse(argv)
    throw new Error('expected UsageError')
  } catch (error) {
    expect(error).toBeInstanceOf(UsageError)
    expect(error.code).toBe(1)
    expect(error.message).toContain(USAGE)
    return error
  }
}

describe('parseArgs', () => {
  it('requires FEATURE and prints usage on missing positional', () => {
    const error = throwsUsage([])
    expect(error.message).toMatch(/FEATURE is required/)
  })

  it('rejects an unknown flag with usage exit 1', () => {
    const error = throwsUsage(['BCED-5250', '--nope'])
    expect(error.message).toMatch(/unknown flag: --nope/)
  })

  it('rejects an unknown --env with usage exit 1', () => {
    const error = throwsUsage(['BCED-5250', '--env', 'prod'])
    expect(error.message).toMatch(/unknown --env/)
    expect(error.message).not.toContain(U6BTX)
    expect(error.message).not.toContain(PQ2SM)
  })

  it('defaults --env to u6btx with the mapped Library URL', () => {
    expect(parse(['BCED-5250'])).toMatchObject({
      feature: 'BCED-5250',
      env: 'u6btx',
      envUrl: U6BTX,
      resume: false,
      approvePlan: false,
    })
  })

  it('maps pq2sm to its Library URL', () => {
    expect(parse(['BCED-5250', '--env', 'pq2sm']).envUrl).toBe(PQ2SM)
  })

  it('parses confirmation flags without inventing a password field', () => {
    const parsed = parse([
      'BCED-5250',
      '--qa-plan', '/tmp/qa_plan_final.md',
      '--automation-user', 'eligible',
      '--ineligible-user', 'hidden',
      '--bind-map', '/tmp/bind.json',
      '--ci-job', 'leaf',
      '--request-file', '/tmp/req.txt',
      '--resume',
      '--run-id', 'run-1',
    ])
    expect(parsed).toMatchObject({
      feature: 'BCED-5250',
      qaPlan: '/tmp/qa_plan_final.md',
      automationUser: 'eligible',
      ineligibleUser: 'hidden',
      bindMap: '/tmp/bind.json',
      ciJob: 'leaf',
      requestFile: '/tmp/req.txt',
      resume: true,
      runId: 'run-1',
    })
    expect(parsed).not.toHaveProperty('password')
  })

  it('accepts --approve-plan as a valueless flag', () => {
    expect(parse(['BCED-5250', '--approve-plan']).approvePlan).toBe(true)
  })

  it('accepts --legacy-plan as a valueless flag', () => {
    expect(parse(['BCED-5250', '--legacy-plan']).legacyPlan).toBe(true)
    expect(parse(['BCED-5250']).legacyPlan).toBe(false)
    expect(USAGE).toContain('[--legacy-plan]')
  })

  it('parses --plan-feedback as a path without inventing a password field', () => {
    const parsed = parse(['BCED-5250', '--plan-feedback', '/tmp/feedback.md'])
    expect(parsed.planFeedback).toBe('/tmp/feedback.md')
    expect(parsed.approvePlan).toBe(false)
    expect(parsed).not.toHaveProperty('password')
    expect(USAGE).toContain('[--approve-plan] [--plan-feedback FEEDBACK_FILE]')
  })

  it('rejects --plan-feedback without a value', () => {
    const error = throwsUsage(['BCED-5250', '--plan-feedback'])
    expect(error.message).toMatch(/--plan-feedback requires a value/)
  })

  it('marks envProvided false when --env is omitted', () => {
    const parsed = parse(['BCED-5250'])
    expect(parsed.envProvided).toBe(false)
    expect(parsed.env).toBe('u6btx')
  })

  it('marks envProvided true when --env is present', () => {
    const parsed = parse(['BCED-5250', '--env', 'pq2sm'])
    expect(parsed.envProvided).toBe(true)
    expect(parsed.env).toBe('pq2sm')
  })
})
