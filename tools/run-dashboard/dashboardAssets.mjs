import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const DASHBOARD_REVISION_HEADER = 'x-dashboard-revision'

const MODULE_ROUTES = Object.freeze([
  '/app.mjs',
  '/browser-actions.mjs',
  '/core/api.mjs',
  '/core/context.mjs',
  '/core/dom.mjs',
  '/core/format.mjs',
  '/core/navigation.mjs',
  '/core/live-refresh.mjs',
  '/core/state.mjs',
  '/core/status.mjs',
  '/views/agent-calls.mjs',
  '/views/annotations-dialog.mjs',
  '/views/annotations-digest.mjs',
  '/views/annotations-editor.mjs',
  '/views/annotations-popover-lifecycle.mjs',
  '/views/annotations-popover.mjs',
  '/views/annotations.mjs',
  '/views/artifact-links.mjs',
  '/views/artifact-table.mjs',
  '/views/artifact-viewer.mjs',
  '/views/attempt-detail.mjs',
  '/views/feature-board.mjs',
  '/views/feature-row.mjs',
  '/views/navigation-actions.mjs',
  '/views/live-execution.mjs',
  '/views/phase-ledger.mjs',
  '/views/phase-row.mjs',
  '/views/run-banners.mjs',
  '/views/run-detail.mjs',
  '/views/run-record-card.mjs',
  '/views/run-record.mjs',
  '/views/run-summary.mjs',
  '/views/run-timeline.mjs',
  '/views/wiki-generation.mjs',
  '/views/wiki-retrieval.mjs',
])

const STYLE_ROUTES = Object.freeze([
  '/styles/annotations.css',
  '/styles/base.css',
  '/styles/ledger.css',
  '/styles/live-execution.css',
  '/styles/shell.css',
  '/styles/tables.css',
  '/styles/viewer.css',
])

const staticPath = (route) => fileURLToPath(new URL('./static' + route, import.meta.url))
const entry = (route, contentType) => Object.freeze({ route, path: staticPath(route), contentType })

export const DASHBOARD_ASSET_MANIFEST = Object.freeze([
  Object.freeze({ route: '/', path: staticPath('/dashboard.html'), contentType: 'text/html; charset=utf-8' }),
  ...MODULE_ROUTES.map((route) => entry(route, 'text/javascript; charset=utf-8')),
  ...STYLE_ROUTES.map((route) => entry(route, 'text/css; charset=utf-8')),
])

const sourceRecords = (manifest, readFile) => manifest.map((asset) => Object.freeze({
  ...asset,
  bytes: Buffer.from(readFile(asset.path)),
}))

const sortedRecords = (records) => [...records].sort((left, right) => (
  left.route.localeCompare(right.route) || left.contentType.localeCompare(right.contentType)
))

export const dashboardRevision = (records) => {
  const hash = createHash('sha256')
  for (const record of sortedRecords(records)) {
    hash.update(JSON.stringify([record.route, record.contentType, record.bytes.length]))
    hash.update('\n')
    hash.update(record.bytes)
    hash.update('\n')
  }
  return hash.digest('hex')
}

const validateLogicalRoutes = (manifest) => {
  for (const { route } of manifest) {
    if (route !== '/' && (!route.startsWith('/') || /^\/assets(?:\/|$)/.test(route))) {
      throw new Error(`${route} must be a logical unscoped route; the snapshot owns /assets/<revision>`)
    }
  }
}

const revisionRoute = (route, revision) => route === '/' ? route : `/assets/${revision}${route}`

const servedBytes = (record, revision) => record.route === '/'
  ? Buffer.from(record.bytes.toString('utf8')
    .replaceAll('__DASHBOARD_REVISION__', revision)
    .replaceAll('__DASHBOARD_ASSET_BASE__', `/assets/${revision}`)
    .replaceAll('href="styles/', `href="/assets/${revision}/styles/`)
    .replaceAll('src="app.mjs"', `src="/assets/${revision}/app.mjs"`))
  : record.bytes

export function snapshotDashboardAssets({
  manifest = DASHBOARD_ASSET_MANIFEST,
  readFile = readFileSync,
} = {}) {
  validateLogicalRoutes(manifest)
  const sources = sourceRecords(manifest, readFile)
  const revision = dashboardRevision(sources)
  const assets = Object.fromEntries(sources.map((record) => {
    const route = revisionRoute(record.route, revision)
    return [route, Object.freeze({
      route,
      contentType: record.contentType,
      bytes: servedBytes(record, revision),
    })]
  }))
  return Object.freeze({ revision, assets: Object.freeze(assets) })
}
