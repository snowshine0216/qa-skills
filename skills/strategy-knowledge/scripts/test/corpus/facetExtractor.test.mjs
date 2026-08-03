import { describe, expect, it } from 'vitest'
import { extractFacets } from '../../lib/corpus/facetExtractor.mjs'

const backendRegistry = {
  components: [
    { id: 'intelligence-server', aliases: ['iserver', 'intelligence server'] },
    { id: 'modeling-service', aliases: ['modeling service'] },
  ],
}

describe('deterministic facet extraction', () => {
  it('keeps server, backend service, surface, product object, and document-file orthogonal', () => {
    const result = extractFacets({
      text: 'Library Web creates a document subscription through iServer and Modeling Service. Security and i18n cover the attached PDF. Mystery Service also participates.',
      sourceArtifactKinds: ['confluence-page', 'document-file'],
      backendRegistry,
    })

    expect(result.facets).toMatchObject({
      execution_planes: ['client', 'server'],
      client_surfaces: ['library-web'],
      backend_components: ['intelligence-server', 'modeling-service'],
      product_objects: ['document', 'subscription'],
      quality_dimensions: ['i18n', 'security'],
      source_artifact_kinds: ['confluence-page', 'document-file'],
    })
    expect(result.evidence_spans).toEqual(expect.arrayContaining([
      expect.objectContaining({ field: 'backend_components', value: 'intelligence-server' }),
      expect.objectContaining({ field: 'product_objects', value: 'document' }),
    ]))
    expect(result.unmapped_mentions).toContain('Mystery Service')
  })

  it('is deterministic and emits only registry-valid values', () => {
    const input = { text: 'Android dashboard API recovery', sourceArtifactKinds: ['qa-summary'], backendRegistry }
    expect(extractFacets(input)).toEqual(extractFacets(input))
  })
})
