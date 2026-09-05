import { describe, it, expect } from 'vitest'
import { buildTriggerParams } from '../../lib/ci/triggerParams.mjs'

describe('buildTriggerParams', () => {
  it('maps Branch, tcList, ExtraArgs, ConfigFile, and webServerUsername', () => {
    const params = buildTriggerParams({
      branch: 'fix/library-home',
      tcList: 'TC73977,TC73978',
      extraArgs: '--locale=en',
      configFile: 'LibraryHomePage.config.xml',
      webServerUsername: 'administrator',
    })
    expect(params).toEqual({
      Branch: 'fix/library-home',
      tcList: 'TC73977,TC73978',
      ExtraArgs: '--locale=en',
      ConfigFile: 'LibraryHomePage.config.xml',
      webServerUsername: 'administrator',
    })
  })

  it('always includes ExtraArgs as empty string when extraArgs is omitted', () => {
    const params = buildTriggerParams({
      branch: 'fix/library-home',
      tcList: 'TC70273',
      configFile: 'GlobalSearchFilter.config.xml',
      webServerUsername: 'admin',
    })
    expect(Object.hasOwn(params, 'ExtraArgs')).toBe(true)
    expect(params.ExtraArgs).toBe('')
  })

  it('uses empty ExtraArgs when extraArgs is null', () => {
    const params = buildTriggerParams({
      branch: 'fix/library-home',
      tcList: 'TC70273',
      extraArgs: null,
    })
    expect(Object.hasOwn(params, 'ExtraArgs')).toBe(true)
    expect(params.ExtraArgs).toBe('')
  })

  it('keeps a stored empty ExtraArgs string (Jenkins Binding)', () => {
    const params = buildTriggerParams({ extraArgs: '' })
    expect(Object.hasOwn(params, 'ExtraArgs')).toBe(true)
    expect(params.ExtraArgs).toBe('')
  })
})
