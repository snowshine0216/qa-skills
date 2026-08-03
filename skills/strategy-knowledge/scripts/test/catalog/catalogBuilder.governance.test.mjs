import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildCatalog } from '../../lib/catalog/catalogBuilder.mjs'

let root
afterEach(() => root && rmSync(root, { recursive: true, force: true }))

describe('catalog governance metadata', () => {
  it('projects availability, status, facets, snapshot, lineage, and compatibility tags', async () => {
    root = mkdtempSync(join(tmpdir(), 'catalog-governance-'))
    mkdirSync(join(root, 'domain'))
    writeFileSync(join(root, 'domain/article.md'), `---
title: Governed article
type: domain
status: reviewed
available_at: 2026-08-03T00:00:00Z
source_snapshot: sha256:s
source_artifacts: [source:page:1@v1]
execution_planes: [server]
client_surfaces: [library-web]
backend_components: [intelligence-server]
product_objects: [document]
quality_dimensions: [security]
source_artifact_kinds: [qa-summary]
---
Governed body`)

    const { catalog } = await buildCatalog(root)

    expect(catalog.entries[0]).toMatchObject({
      status: 'reviewed', available_at: '2026-08-03T00:00:00Z', source_snapshot: 'sha256:s',
      source_artifacts: ['source:page:1@v1'],
      facets: { execution_planes: ['server'], product_objects: ['document'] },
      compatibility_tags: expect.arrayContaining(['plane:server', 'object:document']),
    })
  })
})
