import { describe, it, expect } from 'vitest'
import { parseProfileFlags } from '../../lib/environment/profileCli.mjs'

describe('profileCli — parseProfileFlags', () => {
  it('returns empty structure when no profile flags are present', () => {
    const result = parseProfileFlags([])
    expect(result).toEqual({ cliDefault: null, overrides: {}, supporting: {} })
  })

  it('parses --profile <name> into cliDefault', () => {
    const result = parseProfileFlags(['--profile', 'admin-shared'])
    expect(result.cliDefault).toBe('admin-shared')
  })

  it('parses --profile-project <name>=<value>', () => {
    const result = parseProfileFlags(['--profile-project', 'admin-shared=My Project'])
    expect(result.overrides['admin-shared']).toEqual({ project: 'My Project' })
  })

  it('parses --profile-path <name>=<value>', () => {
    const result = parseProfileFlags(['--profile-path', 'p=/Shared/X/'])
    expect(result.overrides.p).toEqual({ target_path: '/Shared/X/' })
  })

  it('parses --profile-role <name>=<role>', () => {
    const result = parseProfileFlags(['--profile-role', 'p=library'])
    expect(result.overrides.p).toEqual({ role: 'library' })
  })

  it('parses --profile-url-slot / --profile-user-slot', () => {
    const result = parseProfileFlags([
      '--profile-url-slot', 'p=default',
      '--profile-user-slot', 'p=admin',
    ])
    expect(result.overrides.p).toEqual({ url_slot: 'default', user_slot: 'admin' })
  })

  it('accumulates supporting objects with --profile-supporting name=n:t:loc', () => {
    const result = parseProfileFlags([
      '--profile-supporting', 'p=Customer Dataset:dataset:/Public/',
      '--profile-supporting', 'p=Region Attr:attribute:/Schema/',
    ])
    expect(result.supporting.p).toEqual([
      { name: 'Customer Dataset', type: 'dataset', location: '/Public/' },
      { name: 'Region Attr', type: 'attribute', location: '/Schema/' },
    ])
  })

  it('throws a clear error on malformed --profile-project (no =)', () => {
    expect(() => parseProfileFlags(['--profile-project', 'noeq']))
      .toThrow(/--profile-project: expected `name=value`/)
  })

  it('throws a clear error on malformed --profile-supporting (wrong parts)', () => {
    expect(() => parseProfileFlags(['--profile-supporting', 'p=onlytwo:parts']))
      .toThrow(/--profile-supporting: expected `name=obj_name:type:location`/)
  })
})
