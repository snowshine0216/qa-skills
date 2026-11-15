import { describe, expect, it } from 'vitest'
import { countingRunner, failureDetail } from '../../../lib/readers/github/ghRunner.mjs'

describe('failureDetail', () => {
  it('keeps the first meaningful stderr line and masks token-shaped strings', () => {
    const token = `ghp_${'a1'.repeat(18)}`
    expect(failureDetail({ stderr: `\n  HTTP 401 for ${token}\nTry gh auth login` })).toBe('HTTP 401 for [masked]')
  })

  it('names a timeout and falls back to the message', () => {
    expect(failureDetail({ killed: true, stderr: '' })).toBe('gh timed out')
    expect(failureDetail(new Error('spawn gh ENOENT'))).toBe('spawn gh ENOENT')
  })
})

describe('countingRunner', () => {
  it('counts calls and passes results through', async () => {
    const gh = countingRunner(async (args) => ({ stdout: args.join(' ') }))
    expect(await gh.run(['pr', 'list'])).toEqual({ stdout: 'pr list' })
    await gh.run(['pr', 'view'])
    expect(gh.count()).toBe(2)
  })
})
