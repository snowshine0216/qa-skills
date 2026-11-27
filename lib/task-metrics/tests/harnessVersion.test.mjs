// harnessVersionOf: a SKILL.md frontmatter version, the record's harness_version.
import { describe, expect, it } from 'vitest'
import { harnessVersionOf } from '../harnessVersion.mjs'

describe('harnessVersionOf', () => {
  it('reads version from the frontmatter only', () => {
    expect(harnessVersionOf('---\nname: x\nversion: 3.2.0\n---\nversion: 9.9.9')).toBe('3.2.0')
  })

  it('is unknown with no frontmatter or no version', () => {
    expect(harnessVersionOf('no frontmatter\nversion: 1.0.0')).toBe('unknown')
    expect(harnessVersionOf('---\nname: x\n---\n')).toBe('unknown')
    expect(harnessVersionOf(undefined)).toBe('unknown')
  })
})
