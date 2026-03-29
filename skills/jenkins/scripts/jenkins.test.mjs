import { describe, it, expect } from 'vitest'
import { buildAuthHeader, resolveConfig, parseArgs } from './jenkins.mjs'

describe('buildAuthHeader', () => {
  it('returns Basic base64-encoded user:token', () => {
    const header = buildAuthHeader('alice', 'mytoken')
    const expected = 'Basic ' + Buffer.from('alice:mytoken').toString('base64')
    expect(header).toBe(expected)
  })

  it('handles special characters in token', () => {
    const header = buildAuthHeader('user', 'tok/en+123=')
    const expected = 'Basic ' + Buffer.from('user:tok/en+123=').toString('base64')
    expect(header).toBe(expected)
  })
})

describe('resolveConfig', () => {
  it('returns config for the specified --ci label', () => {
    const env = {
      JENKINS_ANDROID_CI_URL: 'http://ci.example.com:8011',
      JENKINS_ANDROID_CI_USER: 'alice',
      JENKINS_ANDROID_CI_TOKEN: 'tok123',
    }
    const config = resolveConfig(env, 'android_ci')
    expect(config).toEqual({
      url: 'http://ci.example.com:8011',
      user: 'alice',
      token: 'tok123',
    })
  })

  it('strips trailing slash from url', () => {
    const env = {
      JENKINS_MY_CI_URL: 'http://ci.example.com/',
      JENKINS_MY_CI_USER: 'u',
      JENKINS_MY_CI_TOKEN: 't',
    }
    const config = resolveConfig(env, 'my_ci')
    expect(config.url).toBe('http://ci.example.com')
  })

  it('throws with helpful message when label vars are missing', () => {
    expect(() => resolveConfig({}, 'missing_ci')).toThrow('JENKINS_MISSING_CI_URL')
  })
})

describe('parseArgs', () => {
  it('extracts --ci flag', () => {
    const result = parseArgs(['--ci', 'android_ci', 'jobs'])
    expect(result.ci).toBe('android_ci')
    expect(result.command).toBe('jobs')
  })

  it('returns ci as null when not provided', () => {
    const result = parseArgs(['jobs'])
    expect(result.ci).toBeNull()
    expect(result.command).toBe('jobs')
  })

  it('extracts --pattern flag', () => {
    const result = parseArgs(['--ci', 'android_ci', 'jobs', '--pattern', 'deploy-*'])
    expect(result.pattern).toBe('deploy-*')
  })

  it('extracts --job flag', () => {
    const result = parseArgs(['--ci', 'android_ci', 'build', '--job', 'my-job'])
    expect(result.job).toBe('my-job')
  })

  it('extracts --build flag', () => {
    const result = parseArgs(['status', '--job', 'my-job', '--build', '42'])
    expect(result.build).toBe('42')
  })

  it('detects --last flag', () => {
    const result = parseArgs(['status', '--job', 'my-job', '--last'])
    expect(result.last).toBe(true)
  })

  it('detects --help flag', () => {
    const result = parseArgs(['--help'])
    expect(result.help).toBe(true)
  })
})
