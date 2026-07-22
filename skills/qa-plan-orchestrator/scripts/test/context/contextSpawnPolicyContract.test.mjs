import { describe, it, expect } from 'vitest'
import { evaluateSpawnPolicy } from '../../lib/context/contextSpawnPolicyContract.mjs'

function validSpawn(overrides = {}) {
  return {
    source_family: 'jira',
    approved_skill: 'jira-cli',
    artifact_paths: ['output/context/jira_issue_BCIN-1.md'],
    status: 'completed',
    disallowed_tools: ['browser', 'generic web fetch'],
    ...overrides,
  }
}

describe('evaluateSpawnPolicy', () => {
  it('passes for one compliant dedicated spawn', () => {
    const result = evaluateSpawnPolicy({ requestedSourceFamilies: ['jira'], spawnHistory: [validSpawn()] })
    expect(result).toEqual({ ok: true, failures: [] })
  })

  it('flags an unknown source family in spawn history', () => {
    const result = evaluateSpawnPolicy({ requestedSourceFamilies: [], spawnHistory: [{ source_family: 'bogus' }] })
    expect(result.failures).toContain('Spawn entry has unknown source family: bogus')
  })

  it('flags a disapproved skill, missing artifact paths, and a non-completed status', () => {
    const spawn = validSpawn({ approved_skill: 'browser', artifact_paths: [], status: 'in-progress' })
    const result = evaluateSpawnPolicy({ requestedSourceFamilies: ['jira'], spawnHistory: [spawn] })
    expect(result.failures.some((f) => /must declare approved skill in \[jira-cli\]/.test(f))).toBe(true)
    expect(result.failures.some((f) => /must declare at least one artifact path/.test(f))).toBe(true)
    expect(result.failures.some((f) => /must end in a completed status/.test(f))).toBe(true)
  })

  it('flags a missing browser-fetch/web-fetch prohibition for a source that disallows them', () => {
    const spawn = validSpawn({ disallowed_tools: [] })
    const result = evaluateSpawnPolicy({ requestedSourceFamilies: ['jira'], spawnHistory: [spawn] })
    expect(result.failures.some((f) => /must explicitly disallow browser fetch\/scraping/.test(f))).toBe(true)
    expect(result.failures.some((f) => /must explicitly disallow generic web fetch/.test(f))).toBe(true)
  })

  it('allows browser fetch for figma (allowsBrowserFetch: true) without a disallow entry', () => {
    const spawn = { source_family: 'figma', approved_skill: 'browser', artifact_paths: ['x'], status: 'completed', disallowed_tools: ['generic web fetch'] }
    const result = evaluateSpawnPolicy({ requestedSourceFamilies: ['figma'], spawnHistory: [spawn] })
    expect(result.failures.some((f) => /disallow browser fetch/.test(f))).toBe(false)
  })

  it('flags a requested source family with zero or more than one dedicated spawn', () => {
    const zero = evaluateSpawnPolicy({ requestedSourceFamilies: ['jira'], spawnHistory: [] })
    expect(zero.failures.some((f) => /must have exactly one dedicated spawn, got 0/.test(f))).toBe(true)

    const two = evaluateSpawnPolicy({ requestedSourceFamilies: ['jira'], spawnHistory: [validSpawn(), validSpawn()] })
    expect(two.failures.some((f) => /must have exactly one dedicated spawn, got 2/.test(f))).toBe(true)
  })

  it('flags a requested source family with no approved rule', () => {
    const result = evaluateSpawnPolicy({ requestedSourceFamilies: ['bogus'], spawnHistory: [] })
    expect(result.failures).toContain('Requested source family has no approved rule: bogus')
  })
})
