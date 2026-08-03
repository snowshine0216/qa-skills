import { describe, expect, it } from 'vitest'
import { validateFacets } from '../../lib/article-schema/facetRegistry.mjs'
import { loadBackendComponentRegistry } from '../../lib/config/backendComponentRegistry.mjs'

describe('facetRegistry', () => {
  it('accepts server-plane knowledge with iServer, Modeling Service, and document coverage', () => {
    const result = validateFacets({
      execution_planes: ['server'],
      client_surfaces: ['library-web'],
      backend_components: ['intelligence-server', 'modeling-service'],
      product_objects: ['document', 'subscription'],
      quality_dimensions: ['functional', 'recovery'],
      source_artifact_kinds: ['confluence-page', 'xmindmark', 'document-file'],
    }, loadBackendComponentRegistry())

    expect(result).toEqual({ valid: true, errors: [] })
  })

  it('reports the exact facet path for an unknown surface or backend component', () => {
    const result = validateFacets({
      execution_planes: ['server'],
      client_surfaces: ['unknown-client'],
      backend_components: ['invented-service'],
      product_objects: ['document'],
      quality_dimensions: [],
      source_artifact_kinds: ['qa-summary'],
    }, loadBackendComponentRegistry())

    expect(result).toEqual({
      valid: false,
      errors: [
        'client_surfaces contains unknown value "unknown-client"',
        'backend_components contains unknown value "invented-service"',
      ],
    })
  })
})

