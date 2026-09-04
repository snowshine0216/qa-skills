import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { RouteCatalogError, compileRouteCatalog, routeFor } from '../../lib/routing/routeCatalog.mjs'

const TOPOLOGY = JSON.parse(readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'config', 'topology.json'),
  'utf8',
))

const cases = [
  ['mstr-kiai/web-dossier', 'm2021', 'direct-source', ['web-dossier-war', 'web-dossier-image']],
  ['mstr-kiai/web-dossier', 'm2609', 'direct-source', ['web-dossier-war', 'web-dossier-image']],
  ['mstr-modules/react-report-editor', 'm2021', 'package-manifest', ['web-dossier-war', 'web-dossier-image']],
  ['mstr-modules/react-report-editor', 'm2609', 'package-manifest', ['web-dossier-war', 'web-dossier-image']],
  ['mstr-kiai/server', 'm2021', 'direct-source', ['server-release-linux', 'iserver-image']],
  ['mstr-kiai/server', 'm2609', 'direct-source', ['server-release-linux', 'iserver-image']],
  ['mstr-kiai/mojojs', 'm2021', 'artifact-manifest-chain', ['web-dossier-war', 'web-dossier-image']],
]

describe('routeFor', () => {
  it.each(cases)('%s on %s resolves its declared route', (repository, releaseLine, propagation, targetIds) => {
    const route = routeFor(TOPOLOGY, repository, releaseLine)

    expect(route).toMatchObject({ repository, release_line: releaseLine, propagation: { kind: propagation } })
    expect(route.terminal.targets.filter((target) => target.required).map((target) => target.id)).toEqual(targetIds)
  })

  it('keeps the report-editor source and web-dossier consuming manifests distinct', () => {
    const route = routeFor(TOPOLOGY, 'mstr-modules/react-report-editor', 'm2021')
    expect(route.propagation).toMatchObject({ source_manifest: 'production/package.json', downstream_manifest: 'production/src/react/package.json' })
  })

  it('does not invent a route for an unsupported repository or release line', () => {
    expect(routeFor(TOPOLOGY, 'mstr-kiai/mojojs', 'm2609')).toBeNull()
    expect(routeFor(TOPOLOGY, 'mstr-kiai/unknown', 'm2021')).toBeNull()
  })

  it('returns a copy so callers cannot mutate the catalog', () => {
    const route = routeFor(TOPOLOGY, 'mstr-kiai/web-dossier', 'm2021')
    route.terminal.targets[0].id = 'changed'

    expect(routeFor(TOPOLOGY, 'mstr-kiai/web-dossier', 'm2021').terminal.targets[0].id).toBe('web-dossier-war')
  })

  it('accepts optional targets declared with required:false while requiring a required target', () => {
    const catalog = structuredClone(TOPOLOGY)
    catalog.routes['mstr-kiai/web-dossier'].m2021.terminal.targets[1].required = false

    expect(compileRouteCatalog(catalog)).toBeDefined()
  })

  it('throws a catalog error instead of treating invalid configuration as an unsupported route', () => {
    const catalog = structuredClone(TOPOLOGY)
    catalog.routes['mstr-kiai/web-dossier'].m2021.terminal.targets[0].required = 'yes'

    expect(() => routeFor(catalog, 'mstr-kiai/web-dossier', 'm2021')).toThrow(RouteCatalogError)
  })
})
