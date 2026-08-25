import { describe, it, expect } from 'vitest'
import { buildTriggerParams } from '../../lib/ci/triggerParams.mjs'
import { WDIO_BRANCH } from '../../lib/plan/authoringTargets.mjs'

const U6BTX = 'https://mci-u6btx-dev.hypernow.microstrategy.com/MicroStrategyLibrary/'

describe('buildTriggerParams', () => {
  it('passes Branch, Tester, TestURL, empty Password, and empty ExtraArgs', () => {
    const params = buildTriggerParams({
      branch: WDIO_BRANCH,
      tester: 'eligible',
      testUrl: U6BTX,
    })
    expect(params).toEqual({
      Branch: WDIO_BRANCH,
      Tester: 'eligible',
      TestURL: U6BTX,
      Password: '',
      ExtraArgs: '',
    })
    expect(params).not.toHaveProperty('ConfigFile')
    expect(params).not.toHaveProperty('tcList')
  })
})
