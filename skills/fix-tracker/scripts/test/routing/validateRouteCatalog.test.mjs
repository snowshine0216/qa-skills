import { describe, expect, it } from 'vitest'
import { validateRouteCatalog } from '../../lib/routing/validateRouteCatalog.mjs'

const validRoute = {
  repository: 'mstr-kiai/web-dossier',
  release_line: 'm2021',
  propagation: { kind: 'direct-source', source_repository: 'mstr-kiai/web-dossier' },
  terminal: {
    targets: [{
      id: 'web-dossier-war', kind: 'build', required: true, repository: 'mstr-kiai/web-dossier',
      source_repository: 'mstr-kiai/web-dossier', ci: 'mstr_internal',
      job: 'web-dossier-.-m2021-.-stage-1-dev', containment: { kind: 'source-ancestry' },
    }],
  },
}

const catalogFor = (route) => ({ routes: { [route.repository]: { [route.release_line]: route } } })

describe('validateRouteCatalog', () => {
  it('accepts a complete direct-source route without mutating it', () => {
    const input = catalogFor(validRoute)
    const before = JSON.stringify(input)

    expect(validateRouteCatalog(input)).toEqual([])
    expect(JSON.stringify(input)).toBe(before)
  })

  it.each([
    ['missing repository', { ...validRoute, repository: '' }],
    ['missing job', { ...validRoute, terminal: { targets: [{ ...validRoute.terminal.targets[0], job: '' }] } }],
    ['missing source repository', { ...validRoute, terminal: { targets: [{ ...validRoute.terminal.targets[0], source_repository: '' }] } }],
    ['missing required target declaration', { ...validRoute, terminal: { targets: [{ ...validRoute.terminal.targets[0], required: false }] } }],
    ['missing image artifact id', {
      ...validRoute,
      terminal: { targets: [{ ...validRoute.terminal.targets[0], kind: 'image', containment: { kind: 'embedded-artifact-ancestry' } }] },
    }],
    ['unknown target kind', { ...validRoute, terminal: { targets: [{ ...validRoute.terminal.targets[0], kind: 'unknown' }] } }],
    ['unknown containment kind', { ...validRoute, terminal: { targets: [{ ...validRoute.terminal.targets[0], containment: { kind: 'unknown' } }] } }],
    ['incomplete manifest coordinates', {
      ...validRoute,
      propagation: { kind: 'artifact-manifest-chain', source_repository: 'mstr-kiai/mojojs', mojo_build: { job: 'mojojs' }, manifests: {} },
    }],
    ['package route missing downstream manifest', {
      ...validRoute,
      propagation: { kind: 'package-manifest', source_repository: 'mstr-modules/react-report-editor', package: '@mstr/react-report-editor', source_manifest: 'production/package.json', downstream_repository: 'mstr-kiai/web-dossier' },
    }],
  ])('rejects %s', (_label, route) => {
    expect(validateRouteCatalog(catalogFor(route))).not.toEqual([])
  })
})
