import { describe, it, expect } from 'vitest'
import { UsageError } from '../../lib/cli/parseArgs.mjs'
import { ENV_URLS } from '../../lib/cli/envMap.mjs'
import { applyFirstWins } from '../../lib/cli/firstWins.mjs'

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
  run_id: 'BCED-5250',
  feature: 'BCED-5250',
  env: 'u6btx',
  env_url: ENV_URLS.u6btx,
  qa_plan: null,
  automation_user: null,
  ineligible_user: null,
  bind_map: null,
  ci_job: null,
  updated_at: '2026-08-24T00:00:00.000Z',
})

describe('applyFirstWins', () => {
  it('returns the same field values when incoming is empty', () => {
    const task = baseTask()
    expect(applyFirstWins(task, {})).toEqual(task)
  })

  it('stamps automation_user when the persisted value is null', () => {
    expect(applyFirstWins(baseTask(), { automation_user: 'eligible' }).automation_user)
      .toBe('eligible')
  })

  it('does not throw when automation_user matches the persisted value', () => {
    const task = { ...baseTask(), automation_user: 'eligible' }
    expect(applyFirstWins(task, { automation_user: 'eligible' }).automation_user)
      .toBe('eligible')
  })

  it('throws UsageError when automation_user differs from the persisted value', () => {
    const task = { ...baseTask(), automation_user: 'eligible' }
    const error = throwsUsage(() => applyFirstWins(task, { automation_user: 'other' }))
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
  ])('stamps %s when the persisted value is null', (key, value) => {
    const task = { ...baseTask(), [key]: null }
    expect(applyFirstWins(task, { [key]: value })[key]).toBe(value)
  })

  it.each([
    ['qa_plan', '/x/qa_plan_final.md'],
    ['bind_map', '/x/bind.json'],
    ['env', 'u6btx'],
    ['ineligible_user', 'hidden'],
    ['ci_job', 'leaf'],
  ])('does not throw when %s matches the persisted value', (key, value) => {
    const task = { ...baseTask(), [key]: value }
    expect(applyFirstWins(task, { [key]: value })[key]).toBe(value)
  })

  it.each([
    ['qa_plan', '/x/qa_plan_final.md', '/y/qa_plan_final.md', '--qa-plan'],
    ['bind_map', '/x/bind.json', '/y/bind.json', '--bind-map'],
    ['env', 'u6btx', 'pq2sm', '--env'],
    ['ineligible_user', 'hidden', 'other', '--ineligible-user'],
    ['ci_job', 'leaf', 'other-job', '--ci-job'],
  ])('throws UsageError when %s differs from the persisted value', (key, persisted, incoming, flag) => {
    const task = { ...baseTask(), [key]: persisted }
    const error = throwsUsage(() => applyFirstWins(task, { [key]: incoming }))
    expect(error.message).toContain(flag)
    expect(error.message).toContain(String(persisted))
    expect(error.message).toMatch(/first persisted value wins/i)
  })

  it('sets env_url from ENV_URLS when stamping env', () => {
    const task = { ...baseTask(), env: null, env_url: null }
    const result = applyFirstWins(task, { env: 'pq2sm' })
    expect(result.env).toBe('pq2sm')
    expect(result.env_url).toBe(ENV_URLS.pq2sm)
  })

  it('leaves env_url unchanged when env is idempotent', () => {
    const task = { ...baseTask(), env: 'pq2sm', env_url: 'https://stale.example/' }
    expect(applyFirstWins(task, { env: 'pq2sm' }).env_url).toBe('https://stale.example/')
  })

  it('skips an incoming empty string without clearing or clashing', () => {
    const task = { ...baseTask(), automation_user: 'eligible' }
    expect(applyFirstWins(task, { automation_user: '' }).automation_user).toBe('eligible')
  })

  it('does not add password to the result', () => {
    const result = applyFirstWins(baseTask(), {
      automation_user: 'eligible',
      password: 'secret',
    })
    expect(result).not.toHaveProperty('password')
    expect(result.automation_user).toBe('eligible')
  })

  it('does not mutate the original task', () => {
    const task = Object.freeze(baseTask())
    const result = applyFirstWins(task, { automation_user: 'eligible' })
    expect(result.automation_user).toBe('eligible')
    expect(task.automation_user).toBeNull()
  })

  it('does not touch updated_at when stamping', () => {
    const task = baseTask()
    expect(applyFirstWins(task, { automation_user: 'eligible' }).updated_at)
      .toBe(task.updated_at)
  })
})
