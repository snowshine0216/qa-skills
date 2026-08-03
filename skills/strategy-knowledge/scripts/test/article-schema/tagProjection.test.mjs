import { describe, expect, it } from 'vitest'
import { isValidProjectedTag, projectFacetTags } from '../../lib/article-schema/tagProjection.mjs'
import { loadBackendComponentRegistry } from '../../lib/config/backendComponentRegistry.mjs'

describe('tagProjection', () => {
  it('projects structured server and document facets in deterministic family order', () => {
    const tags = projectFacetTags({
      execution_planes: ['server', 'client'],
      client_surfaces: ['workstation-native'],
      backend_components: ['modeling-service', 'intelligence-server'],
      product_objects: ['subscription', 'document'],
      quality_dimensions: ['recovery'],
      source_artifact_kinds: ['xmindmark'],
    })

    expect(tags).toEqual([
      'plane:client',
      'plane:server',
      'surface:workstation-native',
      'backend:intelligence-server',
      'backend:modeling-service',
      'object:document',
      'object:subscription',
      'quality:recovery',
      'artifact:xmindmark',
    ])
  })

  it('recognizes projected tags only when their canonical facet value exists', () => {
    const registry = loadBackendComponentRegistry()

    expect(isValidProjectedTag('plane:server', registry)).toBe(true)
    expect(isValidProjectedTag('backend:modeling-service', registry)).toBe(true)
    expect(isValidProjectedTag('object:document', registry)).toBe(true)
    expect(isValidProjectedTag('backend:invented-service', registry)).toBe(false)
    expect(isValidProjectedTag('surface:server', registry)).toBe(false)
  })
})

