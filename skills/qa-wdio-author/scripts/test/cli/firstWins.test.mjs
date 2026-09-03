import { describe, it, expect } from 'vitest'
import { UsageError } from '../../lib/cli/parseArgs.mjs'
import { applyFirstWins } from '../../lib/cli/firstWins.mjs'

const U6BTX = 'https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/'
const PQ2SM = 'https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/'
const CUSTOM = 'https://library.example.com/MicroStrategyLibrary/'
const ENVIRONMENTS = { u6btx: U6BTX, pq2sm: PQ2SM }
const firstWins = (task, incoming) => applyFirstWins(task, incoming, { environments: ENVIRONMENTS })

const throwsUsage = (fn) => {
  try {
    fn()
    throw new Error('expected UsageError')
  } catch (error) {
    expect(error).toBeInstanceOf(UsageError)
    expect(error.code).toBe(1)
    return error
  }
}

const baseTask = () => ({
  run_id: 'FEAT-A',
  feature: 'FEAT-A',
  env: 'u6btx',
  env_url: U6BTX,
  qa_plan: null,
  automation_user: null,
  ineligible_user: null,
  bind_map: null,
  ci_job: null,
  users: [],
  role_env: {},
  updated_at: '2026-08-24T00:00:00.000Z',
})

describe('applyFirstWins', () => {
  it('returns the same field values when incoming is empty', () => {
    const task = baseTask()
    expect(firstWins(task, {})).toEqual(task)
  })

  it('stamps automation_user when the persisted value is null', () => {
    expect(firstWins(baseTask(), { automation_user: 'eligible' }).automation_user)
      .toBe('eligible')
  })

  it('does not throw when automation_user matches the persisted value', () => {
    const task = { ...baseTask(), automation_user: 'eligible' }
    expect(firstWins(task, { automation_user: 'eligible' }).automation_user)
      .toBe('eligible')
  })

  it('throws UsageError when automation_user differs from the persisted value', () => {
    const task = { ...baseTask(), automation_user: 'eligible' }
    const error = throwsUsage(() => firstWins(task, { automation_user: 'other' }))
    expect(error.message).toContain('--automation-user')
    expect(error.message).toContain('eligible')
    expect(error.message).toMatch(/first persisted value wins/i)
  })

  it.each([
    ['qa_plan', '/x/qa_plan_final.md'],
    ['bind_map', '/x/bind.json'],
    ['env', 'pq2sm'],
    ['ineligible_user', 'hidden'],
    ['ci_job', 'leaf'],
    ['legacy_plan', true],
  ])('stamps %s when the persisted value is null', (key, value) => {
    const task = { ...baseTask(), [key]: null }
    expect(firstWins(task, { [key]: value })[key]).toBe(value)
  })

  it.each([
    ['qa_plan', '/x/qa_plan_final.md'],
    ['bind_map', '/x/bind.json'],
    ['env', 'u6btx'],
    ['ineligible_user', 'hidden'],
    ['ci_job', 'leaf'],
    ['legacy_plan', true],
  ])('does not throw when %s matches the persisted value', (key, value) => {
    const task = { ...baseTask(), [key]: value }
    expect(firstWins(task, { [key]: value })[key]).toBe(value)
  })

  it.each([
    ['qa_plan', '/x/qa_plan_final.md', '/y/qa_plan_final.md', '--qa-plan'],
    ['bind_map', '/x/bind.json', '/y/bind.json', '--bind-map'],
    ['env', 'u6btx', 'pq2sm', '--env'],
    ['ineligible_user', 'hidden', 'other', '--ineligible-user'],
    ['ci_job', 'leaf', 'other-job', '--ci-job'],
  ])('throws UsageError when %s differs from the persisted value', (key, persisted, incoming, flag) => {
    const task = { ...baseTask(), [key]: persisted }
    const error = throwsUsage(() => firstWins(task, { [key]: incoming }))
    expect(error.message).toContain(flag)
    expect(error.message).toContain(String(persisted))
    expect(error.message).toMatch(/first persisted value wins/i)
  })

  it('sets env_url from the alias map when stamping env', () => {
    const task = { ...baseTask(), env: null, env_url: null }
    const result = firstWins(task, { env: 'pq2sm' })
    expect(result.env).toBe('pq2sm')
    expect(result.env_url).toBe(PQ2SM)
  })

  it('leaves env_url unchanged when env is idempotent', () => {
    const task = { ...baseTask(), env: 'pq2sm', env_url: 'https://stale.example/' }
    expect(firstWins(task, { env: 'pq2sm' }).env_url).toBe('https://stale.example/')
  })

  it('stamps env_url when persisted env_url is unset', () => {
    const task = { ...baseTask(), env_url: null }
    expect(firstWins(task, { env_url: CUSTOM }).env_url).toBe(CUSTOM)
  })

  it('does not override a first persisted env_url', () => {
    const error = throwsUsage(() => firstWins(baseTask(), { env_url: CUSTOM }))
    expect(error.message).toContain('--env-url')
    expect(error.message).toContain(U6BTX)
    expect(error.message).toMatch(/first persisted value wins/i)
  })

  it('stamps users when the persisted list is empty', () => {
    const users = [{ role: 'author', username: 'alice' }]
    expect(firstWins(baseTask(), { users }).users).toEqual(users)
  })

  it('throws when incoming users differ from the persisted list', () => {
    const task = { ...baseTask(), users: [{ role: 'author', username: 'alice' }] }
    const error = throwsUsage(() => firstWins(task, {
      users: [{ role: 'author', username: 'bob' }],
    }))
    expect(error.message).toContain('--user')
    expect(error.message).toMatch(/first persisted value wins/i)
  })

  it('stamps role_env names only', () => {
    const result = firstWins(baseTask(), { role_env: { author: 'AUTHOR_PASSWORD' } })
    expect(result.role_env).toEqual({ author: 'AUTHOR_PASSWORD' })
    expect(result).not.toHaveProperty('password')
    expect(result).not.toHaveProperty('password_env')
  })

  it('throws when incoming role_env names differ', () => {
    const task = { ...baseTask(), role_env: { author: 'AUTHOR_PASSWORD' } }
    const error = throwsUsage(() => firstWins(task, { role_env: { author: 'OTHER_PASSWORD' } }))
    expect(error.message).toContain('--password-env')
    expect(error.message).toMatch(/first persisted value wins/i)
  })

  it('skips an incoming empty string without clearing or clashing', () => {
    const task = { ...baseTask(), automation_user: 'eligible' }
    expect(firstWins(task, { automation_user: '' }).automation_user).toBe('eligible')
  })

  it('does not add password to the result', () => {
    const result = firstWins(baseTask(), {
      automation_user: 'eligible',
      password: 'secret',
    })
    expect(result).not.toHaveProperty('password')
    expect(result.automation_user).toBe('eligible')
  })

  it('does not mutate the original task', () => {
    const task = Object.freeze(baseTask())
    const result = firstWins(task, { automation_user: 'eligible' })
    expect(result.automation_user).toBe('eligible')
    expect(task.automation_user).toBeNull()
  })

  it('does not touch updated_at when stamping', () => {
    const task = baseTask()
    expect(firstWins(task, { automation_user: 'eligible' }).updated_at)
      .toBe(task.updated_at)
  })
})
