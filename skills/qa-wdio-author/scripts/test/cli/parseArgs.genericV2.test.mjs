import { describe, it, expect } from 'vitest'
import { parseArgs, USAGE, UsageError } from '../../lib/cli/parseArgs.mjs'

const U6BTX = 'https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/'
const PQ2SM = 'https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/'
const CUSTOM = 'https://library.example.com/MicroStrategyLibrary/'

const CONFIG = {
  environments: { u6btx: U6BTX, pq2sm: PQ2SM },
  defaults: { default_env_alias: 'u6btx' },
}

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

describe('parseArgs generic-v2', () => {
  it('resolves --env from the supplied alias map', () => {
    expect(parse(['FEAT-A', '--env', 'pq2sm']).envUrl).toBe(PQ2SM)
  })

  it('accepts --env-url and canonicalizes a trailing slash', () => {
    const parsed = parse([
      'FEAT-A',
      '--env-url',
      'https://library.example.com/MicroStrategyLibrary',
    ])
    expect(parsed.envUrl).toBe(CUSTOM)
    expect(parsed.envUrlProvided).toBe(true)
    expect(parsed.envProvided).toBe(false)
  })

  it('rejects an unknown --env with usage exit 1 and no URL', () => {
    const error = throwsUsage(['FEAT-A', '--env', 'prod'])
    expect(error.message).toMatch(/unknown --env/)
    expect(error.message).not.toContain(U6BTX)
    expect(error.message).not.toContain(PQ2SM)
  })

  it('rejects an invalid --env-url with usage exit 1', () => {
    const error = throwsUsage(['FEAT-A', '--env-url', 'http://example.com/MicroStrategyLibrary/'])
    expect(error.message).toMatch(/https/i)
  })

  it('parses repeatable --user role=username pairs', () => {
    const parsed = parse([
      'FEAT-A',
      '--user', 'author=alice',
      '--user', 'reviewer=bob',
    ])
    expect(parsed.users).toEqual([
      { role: 'author', username: 'alice' },
      { role: 'reviewer', username: 'bob' },
    ])
  })

  it('rejects --user without a role or username', () => {
    expect(throwsUsage(['FEAT-A', '--user', '=alice']).message).toMatch(/role/)
    expect(throwsUsage(['FEAT-A', '--user', 'author=']).message).toMatch(/username/)
  })

  it('stores --password-env names only and never a password value', () => {
    const parsed = parse([
      'FEAT-A',
      '--user', 'author=alice',
      '--password-env', 'author=AUTHOR_PASSWORD',
    ])
    expect(parsed.passwordEnv).toEqual({ author: 'AUTHOR_PASSWORD' })
    expect(parsed).not.toHaveProperty('password')
    expect(JSON.stringify(parsed)).not.toMatch(/secret|PASSWORD_VALUE/i)
  })

  it('rejects --password as an unknown flag', () => {
    expect(throwsUsage(['FEAT-A', '--password', 'secret']).message).toMatch(/unknown flag: --password/)
  })

  it('parses --supersede-run', () => {
    expect(parse(['FEAT-A', '--supersede-run', '20260826T014221Z-de286737']).supersedeRun)
      .toBe('20260826T014221Z-de286737')
  })

  it('does not name tracer feature, spec, or bind roles in USAGE', () => {
    expect(USAGE).not.toMatch(/BCED-5250|ItemInfo_Description|itemInfoDescription/)
    expect(USAGE).not.toMatch(/homeDashboard|homeReport|folderDocument|folderReport/)
  })
})
