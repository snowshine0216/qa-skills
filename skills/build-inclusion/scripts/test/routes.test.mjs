import { describe, it, expect } from 'vitest'
import { parsePrUrl, routeFor, MOJO_SOURCE_PREFIX } from '../lib/routes.mjs'

describe('parsePrUrl', () => {
  it('parses a GitHub PR URL', () => {
    expect(parsePrUrl('https://github.com/mstr-kiai/server/pull/15127')).toEqual({
      url: 'https://github.com/mstr-kiai/server/pull/15127',
      owner: 'mstr-kiai',
      repo: 'server',
      repoFull: 'mstr-kiai/server',
      number: 15127,
    })
  })
  it('accepts a trailing path such as /files', () => {
    expect(parsePrUrl('https://github.com/mstr-kiai/mojojs/pull/10752/files').number).toBe(10752)
  })
  it.each([
    'https://github.com/mstr-kiai/server/issues/1',
    'https://github.com/../server/pull/1',
    'https://example.com/a/b/pull/1',
    'not a url',
  ])('rejects %s', (url) => {
    expect(parsePrUrl(url)).toBeNull()
  })
})

describe('routeFor', () => {
  it.each([
    ['mstr-kiai/server', { method: 'sha', kind: 'image', image: 'iserver', gitRepo: 'mstr-kiai/server' }],
    ['mstr-kiai/web-dossier', { method: 'sha', kind: 'image', image: 'web-dossier', gitRepo: 'mstr-kiai/web-dossier' }],
    ['mstr-kiai/biweb', { method: 'sha', kind: 'image', image: 'biweb', gitRepo: 'mstr-kiai/biweb' }],
    ['mstr-modules/react-report-editor', { method: 'sha', kind: 'rre', image: 'web-dossier', gitRepo: 'mstr-kiai/web-dossier' }],
    ['mstr-kiai/mojojs', { method: 'fingerprint', kind: 'mojo', image: 'web-dossier' }],
    ['mstr-kiai/dossier-mobile', { method: 'sha', kind: 'ios', mobile: true }],
    ['mstr-kiai/binsource', { method: 'sha', kind: 'snapshot', image: 'iserver', snapshotRepo: 'mstr-kiai/binsource', metadata: true }],
    ['mstr-kiai/admin-rest', { method: 'pin', kind: 'pin', image: 'web-dossier', gitRepo: 'mstr-kiai/web-dossier', artifact: 'admin-rest' }],
    ['mstr-kiai/workstation-homescreen-admin', { method: 'pin', kind: 'pin', image: 'web-dossier', gitRepo: 'mstr-kiai/admin-hub', artifact: 'workstation-homescreen-admin' }],
    ['mstr-modules/react-qualification-panel', {
      method: 'sha', kind: 'rreDep', image: 'web-dossier', gitRepo: 'mstr-kiai/web-dossier',
      package: '@mstr/react-qualification-panel', packageJson: 'production/package.json',
    }],
  ])('%s', (repoFull, expected) => {
    expect(routeFor(repoFull)).toEqual(expected)
  })
  it('workstation-settings is a client-only repository with a stated reason', () => {
    expect(routeFor('mstr-kiai/workstation-settings')).toEqual({
      method: 'unknown',
      kind: 'client',
      reason: 'mstr-kiai/workstation-settings ships in the Workstation app, not in a server image or container; check the Workstation build',
    })
  })
  it('productstrings is confirmed in the served UI and merges into next', () => {
    expect(routeFor('mstr-kiai/productstrings')).toEqual({
      method: 'ui',
      kind: 'strings',
      expectedBase: 'next',
      reason: 'mstr-kiai/productstrings ships string bundles that each consuming plugin pulls at build time, and no deployed build records which bundle it holds; confirm the changed strings in the served UI (new text shown, old text gone)',
    })
  })
  it('unknown for any other repository', () => {
    expect(routeFor('someone/else')).toEqual({ method: 'unknown', kind: 'none' })
  })
  it('exposes the mojo source prefix', () => {
    expect(MOJO_SOURCE_PREFIX).toBe('production/code/mojo/js/source/')
  })
})
