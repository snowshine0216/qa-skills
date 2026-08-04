import { describe, expect, it } from 'vitest'
import { readdirSync } from 'node:fs'
import { dirname, extname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DASHBOARD_ASSET_MANIFEST, snapshotDashboardAssets } from '../dashboardAssets.mjs'

const STATIC_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'static')

const filesBelow = (root) => readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
  const path = join(root, entry.name)
  return entry.isDirectory() ? filesBelow(path) : [path]
})

const FIXTURE_BYTES = Object.freeze({
  shell: '<x>__DASHBOARD_REVISION__ __DASHBOARD_ASSET_BASE__</x>',
  app: 'export{}\n',
  style: 'Z',
})

const FIXTURE_MANIFEST = Object.freeze([
  Object.freeze({ route: '/z.css', path: 'style', contentType: 'text/css; charset=utf-8' }),
  Object.freeze({ route: '/', path: 'shell', contentType: 'text/html; charset=utf-8' }),
  Object.freeze({ route: '/app.mjs', path: 'app', contentType: 'text/javascript; charset=utf-8' }),
])

describe('dashboard asset snapshot', () => {
  it('derives a deterministic revision before substituting the shell placeholders', () => {
    // Production mutation caught: hashing the substituted shell makes its
    // revision self-referential; hashing files in manifest order makes the
    // same allow-list produce a different revision after harmless reordering.
    const snapshot = snapshotDashboardAssets({
      manifest: FIXTURE_MANIFEST,
      readFile: (path) => Buffer.from(FIXTURE_BYTES[path]),
    })

    expect(snapshot.revision).toBe('dbaab54fdd7ecdb7fb0710a7d98b6659c307106416d03513f2303cbcb2be052b')
    expect(snapshot.assets['/'].bytes.toString()).toBe(
      `<x>${snapshot.revision} /assets/${snapshot.revision}</x>`,
    )
    expect(Object.keys(snapshot.assets).sort()).toEqual([
      '/',
      `/assets/${snapshot.revision}/app.mjs`,
      `/assets/${snapshot.revision}/z.css`,
    ].sort())

    const reordered = snapshotDashboardAssets({
      manifest: Object.freeze([...FIXTURE_MANIFEST].reverse()),
      readFile: (path) => Buffer.from(FIXTURE_BYTES[path]),
    })
    const changed = snapshotDashboardAssets({
      manifest: FIXTURE_MANIFEST,
      readFile: (path) => Buffer.from(path === 'app' ? 'export const changed = true\n' : FIXTURE_BYTES[path]),
    })
    expect(reordered.revision).toBe(snapshot.revision)
    expect(changed.revision).not.toBe(snapshot.revision)
  })

  it('keeps the complete module and style graph inside a frozen explicit allow-list', () => {
    // Production mutation caught: adding a browser import on disk without its
    // allow-list entry would make the shell load but leave that domain at 404.
    const diskRoutes = filesBelow(STATIC_ROOT)
      .filter((path) => ['.mjs', '.css'].includes(extname(path)))
      .map((path) => '/' + relative(STATIC_ROOT, path))
      .sort()
    const manifestRoutes = DASHBOARD_ASSET_MANIFEST
      ?.filter(({ route }) => route !== '/')
      .map(({ route }) => route)
      .sort()

    expect(manifestRoutes).toEqual(diskRoutes)
    expect(Object.isFrozen(DASHBOARD_ASSET_MANIFEST)).toBe(true)
    expect(DASHBOARD_ASSET_MANIFEST.every(Object.isFrozen)).toBe(true)
  })

  it('rejects pre-scoped asset routes that could bypass the computed revision', () => {
    // Production mutation caught: preserving `/assets/<caller-value>/...`
    // creates an exact lookup that routeDashboardAsset serves before comparing
    // the caller value with the snapshot revision.
    const manifest = Object.freeze([
      Object.freeze({
        route: '/assets/test-revision/app.mjs',
        path: 'app',
        contentType: 'text/javascript; charset=utf-8',
      }),
    ])

    expect(() => snapshotDashboardAssets({
      manifest,
      readFile: () => Buffer.from('export{}\n'),
    })).toThrow(/logical unscoped route/i)
  })
})
