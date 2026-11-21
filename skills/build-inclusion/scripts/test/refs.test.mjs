import { describe, it, expect } from 'vitest'
import { isCommitSha, isCompareRef, refProblem } from '../lib/refs.mjs'

describe('isCommitSha', () => {
  it('accepts 7 to 40 lower-case hex characters', () => {
    expect(isCommitSha('bfc5000')).toBe(true)
    expect(isCommitSha('a'.repeat(40))).toBe(true)
  })
  it('rejects anything else', () => {
    for (const ref of ['bfc500', 'a'.repeat(41), 'BFC5000', 'v1.2.3', 'main', '../x', 'abc0001?x=1', null, undefined]) {
      expect(isCommitSha(ref)).toBe(false)
    }
  })
})

describe('isCompareRef', () => {
  it('accepts a commit SHA or a v<digits and dots> tag', () => {
    expect(isCompareRef('bfc5000')).toBe(true)
    expect(isCompareRef('v1.2612.141')).toBe(true)
  })
  it('accepts a devops installation snapshot tag', () => {
    expect(isCompareRef('11.6.1200.0146_installation_start')).toBe(true)
    expect(isCompareRef('11.6;x_installation_start')).toBe(false)
    expect(isCompareRef('11.6.1200.0146_container_start')).toBe(false)
  })
  it('rejects branch names, prerelease tags and path tricks', () => {
    for (const ref of ['main', 'v1.2.3-beta.1', 'v', 'v1..2', '1.2.3', 'a...b', '../../x', 'v1.2/x']) {
      expect(isCompareRef(ref)).toBe(false)
    }
  })
})

describe('refProblem', () => {
  it('null for a valid pair', () => {
    expect(refProblem('1111111', 'v1.2.3')).toBeNull()
  })
  it('names the bad merge SHA first, then the bad deployed ref', () => {
    expect(refProblem('main', 'bfc5000')).toBe('merge SHA "main" is not a commit SHA')
    expect(refProblem('1111111', 'x/y')).toBe('deployed ref "x/y" is not a commit SHA, a v<version> tag, or a <version>_installation_start tag')
  })
})
