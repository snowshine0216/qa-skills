import { describe, expect, it } from 'vitest'
import { artifactFileName } from '../lib/artifactFileName.mjs'

describe('artifact filename', () => {
  it.each([
    [{ source_path: 'knowledge/staging/2dad.json', path: 'ignored.md' }, '2dad.json'],
    [{ path: 'cross-functional/xf_acl_gate.md' }, 'xf_acl_gate.md'],
    [{ title: 'Semantic title', artifact_id: 'proposal:one' }, 'Semantic title'],
    [{ artifact_id: 'proposal:one' }, 'proposal:one'],
  ])('derives a stable primary filename from %o', (artifact, expected) => {
    expect(artifactFileName(artifact)).toBe(expected)
  })

  it('does not mutate the input artifact while removing trailing separators', () => {
    const artifact = { source_path: 'knowledge/staging/2dad.json///', path: 'ignored.md' }

    expect(artifactFileName(artifact)).toBe('2dad.json')
    expect(artifact).toEqual({ source_path: 'knowledge/staging/2dad.json///', path: 'ignored.md' })
  })
})
