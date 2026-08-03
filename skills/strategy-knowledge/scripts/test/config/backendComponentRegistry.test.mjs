import { describe, expect, it } from 'vitest'
import {
  loadBackendComponentRegistry,
  normalizeBackendComponentMentions,
  validateBackendComponentRegistry,
} from '../../lib/config/backendComponentRegistry.mjs'

describe('backendComponentRegistry', () => {
  it('maps iServer and Modeling Service aliases to distinct canonical components', () => {
    const registry = loadBackendComponentRegistry()

    expect(normalizeBackendComponentMentions(['iServer', 'Modeling Service'], registry)).toEqual({
      backend_components: ['intelligence-server', 'modeling-service'],
      unmapped_component_mentions: [],
    })
  })

  it('preserves unknown service mentions for review instead of inventing tags', () => {
    const registry = loadBackendComponentRegistry()

    expect(normalizeBackendComponentMentions(['iServer', 'Quantum Backend'], registry)).toEqual({
      backend_components: ['intelligence-server'],
      unmapped_component_mentions: ['Quantum Backend'],
    })
  })

  it('deduplicates aliases while retaining registry order', () => {
    const registry = loadBackendComponentRegistry()

    expect(normalizeBackendComponentMentions(['modeling-service', 'iserver', 'Intelligence Server'], registry)).toEqual({
      backend_components: ['intelligence-server', 'modeling-service'],
      unmapped_component_mentions: [],
    })
  })

  it('rejects unsupported lifecycle states and aliases owned by two components', () => {
    const registry = structuredClone(loadBackendComponentRegistry())
    registry.components[0].status = 'mystery'
    registry.components[1].aliases.push('iserver')

    expect(validateBackendComponentRegistry(registry)).toEqual({
      valid: false,
      errors: [
        'component "intelligence-server" has unsupported status "mystery"',
        'backend alias "iserver" is assigned to multiple components',
      ],
    })
  })
})
