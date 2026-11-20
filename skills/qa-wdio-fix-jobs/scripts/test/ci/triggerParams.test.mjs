import { describe, it, expect } from 'vitest'
import { buildTriggerParams, rerunParams } from '../../lib/ci/triggerParams.mjs'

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

// ADR 0055: the approved-draft CI rerun is the failed job itself on the fix branch, its other parameters the
// job's stored defaults (jenkins.mjs job → parameters); a job without a Branch parameter cannot be rerun.
describe('rerunParams', () => {
  const defaults = { Branch: 'm2021', tcList: '', ExtraArgs: '', ConfigFile: 'Menubar.config.xml', webServerUsername: 'administrator', TOLERANCE: '0.1' }

  it('the fix branch and the TCs, the stored ExtraArgs / ConfigFile / webServerUsername, nothing the job lacks', () => {
    expect(rerunParams(defaults, { branch: 'areview/afternoon/TC1', caseIds: ['TC1', 'TC2'] })).toEqual({
      params: { Branch: 'areview/afternoon/TC1', tcList: 'TC1,TC2', ExtraArgs: '', ConfigFile: 'Menubar.config.xml', webServerUsername: 'administrator' },
    })
    const { ConfigFile, webServerUsername, ...lean } = defaults
    expect(rerunParams(lean, { branch: 'areview/afternoon/TC1', caseIds: ['TC1'] })).toEqual({ params: { Branch: 'areview/afternoon/TC1', tcList: 'TC1', ExtraArgs: '' } })
  })

  it('a job without a Branch or tcList parameter → a reason, no params', () => {
    expect(rerunParams({ tcList: '' }, { branch: 'areview/a/TC1', caseIds: ['TC1'] })).toEqual({ reason: 'the job has no Branch parameter' })
    expect(rerunParams({ Branch: '' }, { branch: 'areview/a/TC1', caseIds: ['TC1'] })).toEqual({ reason: 'the job has no tcList parameter' })
    expect(rerunParams(null, { branch: 'areview/a/TC1', caseIds: ['TC1'] })).toEqual({ reason: 'the job has no Branch parameter' })
  })
})
