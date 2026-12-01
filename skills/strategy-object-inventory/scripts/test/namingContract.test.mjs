import { describe, it, expect } from 'vitest'
import { namingProblems, OBJECT_NAME_PREFIXES } from '../lib/namingContract.mjs'

describe('namingProblems', () => {
  it('names the prefix for each typed object', () => {
    expect(OBJECT_NAME_PREFIXES).toEqual({ report: 'RPT_', dashboard: 'DSH_' })
  })

  it('accepts a prefixed report and dashboard', () => {
    expect(namingProblems({ name: 'RPT_BCFR6864_Plain', object_type: 'report' })).toEqual([])
    expect(namingProblems({ name: 'DSH_BCFR6864_Ref', object_type: 'dashboard' })).toEqual([])
  })

  it('rejects a created report or dashboard without its prefix', () => {
    expect(namingProblems({ name: 'BCFR6864_Plain', object_type: 'report' }))
      .toEqual(['report name BCFR6864_Plain must start with RPT_'])
    expect(namingProblems({ name: 'RPT_Wrong', object_type: 'dashboard' }))
      .toEqual(['dashboard name RPT_Wrong must start with DSH_'])
  })

  it('leaves other object types alone', () => {
    expect(namingProblems({ name: 'qa8194-noemail', object_type: 'user' })).toEqual([])
    expect(namingProblems({ name: 'FLT_X', object_type: 'filter' })).toEqual([])
  })
})
