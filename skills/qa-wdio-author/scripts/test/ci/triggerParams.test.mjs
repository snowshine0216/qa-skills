import { describe, it, expect } from 'vitest'
import { buildTriggerParams } from '../../lib/ci/triggerParams.mjs'
import { localRunSuites } from '../local-run/fixtures/suites.mjs'

describe('buildTriggerParams', () => {
  it('passes Branch, Tester, TestURL, empty Password, and empty ExtraArgs', () => {
    const { sqlView } = localRunSuites()
    const params = buildTriggerParams({
      branch: sqlView.contract.ci.head,
      tester: sqlView.username,
      testUrl: sqlView.baseUrl,
    })
    expect(params).toEqual({
      Branch: sqlView.contract.ci.head,
      Tester: sqlView.username,
      TestURL: sqlView.baseUrl,
      Password: '',
      ExtraArgs: '',
    })
    expect(params).not.toHaveProperty('ConfigFile')
    expect(params).not.toHaveProperty('tcList')
  })
})
