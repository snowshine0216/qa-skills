import { describe, expect, it } from 'vitest'
import {
  loadSourceRegistry,
  resolveSource,
  validateSourceRegistry,
} from '../../lib/config/sourceRegistry.mjs'

const validRegistry = () => ({
  schema_version: 1,
  default_source: 'cqt-feature-qa',
  sources: [
    {
      id: 'cqt-feature-qa',
      kind: 'confluence',
      space_key: 'CQT',
      root_page_id: '4895441192',
      release_folder_pattern: '^(\\d{2})[._](\\d{2})$',
      feature_page_pattern: '^([A-Za-z][A-Za-z0-9]*-\\d+)',
      exclude_page_ids: ['5361435216'],
      publish_policy: 'approved-only',
      pilot_release: '26.08',
      sync: {
        page_workers: 4,
        attachment_workers: 2,
        xmind_workers: 2,
        max_attempts: 3,
        initial_backoff_ms: 1000,
        max_backoff_ms: 30000,
      },
    },
  ],
})

describe('sourceRegistry', () => {
  it('resolves the configured default source without a caller-supplied page ID', () => {
    const source = resolveSource(validRegistry())

    expect(source.id).toBe('cqt-feature-qa')
    expect(source.root_page_id).toBe('4895441192')
    expect(source.pilot_release).toBe('26.08')
  })

  it('resolves a named source only from the committed registry', () => {
    const registry = validRegistry()
    registry.sources.push({
      ...registry.sources[0],
      id: 'secondary-feature-qa',
      root_page_id: '6000000000',
    })

    expect(resolveSource(registry, 'secondary-feature-qa').root_page_id).toBe('6000000000')
    expect(() => resolveSource(registry, 'not-configured')).toThrow('Unknown source "not-configured"')
  })

  it('rejects duplicate source IDs and a default that cannot be resolved', () => {
    const registry = validRegistry()
    registry.default_source = 'missing-default'
    registry.sources.push({ ...registry.sources[0] })

    expect(validateSourceRegistry(registry)).toEqual({
      valid: false,
      errors: [
        'default_source "missing-default" does not match a configured source',
        'sources contains duplicate id "cqt-feature-qa"',
      ],
    })
  })

  it('rejects missing page identity, invalid patterns, unsafe worker counts, and credential fields', () => {
    const registry = validRegistry()
    registry.sources[0] = {
      ...registry.sources[0],
      root_page_id: 'not-a-page-id',
      release_folder_pattern: '[',
      sync: { ...registry.sources[0].sync, page_workers: 0, api_token: 'also-forbidden' },
      api_token: 'must-not-live-in-config',
    }

    const result = validateSourceRegistry(registry)

    expect(result.valid).toBe(false)
    expect(result.errors).toEqual([
      'source "cqt-feature-qa" root_page_id must contain digits only',
      'source "cqt-feature-qa" release_folder_pattern is not a valid regular expression',
      'source "cqt-feature-qa" sync.page_workers must be a positive integer',
      'source "cqt-feature-qa" contains forbidden credential field "api_token"',
      'source "cqt-feature-qa" contains forbidden credential field "sync.api_token"',
    ])
  })

  it('loads and freezes the committed source registry', () => {
    const registry = loadSourceRegistry()
    const source = resolveSource(registry)

    expect(source.root_page_id).toBe('4895441192')
    expect(source.sync).toEqual({
      page_workers: 4,
      attachment_workers: 2,
      xmind_workers: 2,
      max_attempts: 3,
      initial_backoff_ms: 1000,
      max_backoff_ms: 30000,
    })
    expect(Object.isFrozen(registry)).toBe(true)
    expect(Object.isFrozen(source.sync)).toBe(true)
  })
})
