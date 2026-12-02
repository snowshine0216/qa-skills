import { describe, it, expect } from 'vitest'
import { parseLatestBuild, jenkinsClient } from '../../lib/find/jenkins.mjs'

const BUILD = {
  number: 11885,
  result: 'SUCCESS',
  url: 'https://jenkins/job/image/11885/',
  actions: [
    { lastBuiltRevision: { SHA1: 'aabbccddee' } },
    { parameters: [
      { name: 'APPLICATION_VERSION', value: '11.7.0100.00206' },
      { name: 'APPLICATION_COMMIT_HASH', value: 'ffeeddccbb' },
      {
        name: 'METRICS_DOCKER',
        value: '[{"DOCKER_BUILD_REPOSITORY":"other","DOCKER_BUILD_TAG":"wrong"},{"DOCKER_BUILD_REPOSITORY":"iserver","DOCKER_BUILD_TAG":"ubi-m2021-.-11.7.0100.00206","DOCKER_BUILD_STATUS":"PASS"}\u001b[0m]',
      },
    ] },
  ],
}

describe('parseLatestBuild', () => {
  it('extracts the build, source commit, version, and exact iserver tag', () => {
    expect(parseLatestBuild(BUILD, 'iserver')).toEqual({
      number: 11885,
      result: 'SUCCESS',
      url: 'https://jenkins/job/image/11885/',
      commit: 'ffeeddccbb',
      version: '11.7.0100.00206',
      imageTag: 'ubi-m2021-.-11.7.0100.00206',
    })
  })
  it('falls back to the checked-out revision and keeps absent optional values null', () => {
    expect(parseLatestBuild({ ...BUILD, actions: [{ lastBuiltRevision: { SHA1: 'aabbccddee' } }] }, 'iserver'))
      .toMatchObject({ commit: 'aabbccddee', version: null, imageTag: null })
  })
})

describe('jenkinsClient', () => {
  it('uses the shared Jenkins CLI and reports command failures', () => {
    const calls = []
    const client = jenkinsClient((command) => {
      calls.push(command)
      return { status: 0, stdout: JSON.stringify(BUILD), stderr: '' }
    }, '/node', '/jenkins.mjs')
    expect(client.latestBuild('job-name', 'iserver')).toMatchObject({ number: 11885 })
    expect(calls[0]).toMatchObject({ cmd: '/node' })
    expect(calls[0].args).toContain('lastSuccessfulBuild')

    const failed = jenkinsClient(() => ({ status: 2, stdout: '', stderr: 'denied\nmore' }), '/node', '/jenkins.mjs')
    expect(() => failed.latestBuild('job-name')).toThrow(/jenkins job-name failed: denied/)
  })
})
