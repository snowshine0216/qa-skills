import { describe, it, expect } from 'vitest'
import { parseArgs, USAGE, UsageError } from '../../lib/cli/parseArgs.mjs'
import { DEFAULT_ENV, ENV_URLS } from '../../lib/cli/envMap.mjs'

const throwsUsage = (argv) => {
  try {
    parseArgs(argv)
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
    expect(error.message).not.toMatch(/http/)
  })

  it('defaults --env to u6btx with the mapped Library URL', () => {
    expect(parseArgs(['BCED-5250'])).toMatchObject({
      feature: 'BCED-5250',
      env: DEFAULT_ENV,
      envUrl: ENV_URLS.u6btx,
      resume: false,
      approvePlan: false,
    })
  })

  it('maps pq2sm to its Library URL', () => {
    expect(parseArgs(['BCED-5250', '--env', 'pq2sm']).envUrl).toBe(ENV_URLS.pq2sm)
  })

  it('parses confirmation flags without inventing a password field', () => {
    const parsed = parseArgs([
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
    expect(parseArgs(['BCED-5250', '--approve-plan']).approvePlan).toBe(true)
  })

  it('marks envProvided false when --env is omitted', () => {
    const parsed = parseArgs(['BCED-5250'])
    expect(parsed.envProvided).toBe(false)
    expect(parsed.env).toBe('u6btx')
  })

  it('marks envProvided true when --env is present', () => {
    const parsed = parseArgs(['BCED-5250', '--env', 'pq2sm'])
    expect(parsed.envProvided).toBe(true)
    expect(parsed.env).toBe('pq2sm')
  })
})
