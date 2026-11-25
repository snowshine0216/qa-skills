// Feature delivery API (SPEC-feature-delivery §6, plan T2). Pure: ({ ledger, options, params }) →
// { status, body }. The tab reads one release: ?release=<r> (default the newest tracked release by
// version order), with the dimension filters kind, ai (yes | no) and project. The page's time span
// never applies. ledger.deliveryReleases is the tracked list (readers/delivery/inputsRead.mjs).
// releasePanel: one Releases panel line per tracked release (date, state, last sync; delivery/releaseState.mjs).
import { computeOne } from '../metrics/compute.mjs'
import { DELIVERY_IDS } from '../metrics/delivery/index.mjs'
import { rowPredicate } from '../metrics/filters.mjs'
import { byNewestRelease, isReleaseName, newestRelease } from '../delivery/releases.mjs'
import { deliveryFeatures } from './deliveryFeatures.mjs'
import { releaseStates } from '../delivery/releaseState.mjs'

const reply = (status, body) => ({ status, body })
const KINDS = Object.freeze(['feature', 'er-story'])
const AI = Object.freeze({ yes: true, no: false })

export const isDeliveryMetric = (id) => DELIVERY_IDS.includes(id)

// A ?release that is present must be a release name (any route): → the 400 body, or null.
export const releaseParamError = (params) => {
  const release = params.get('release')
  return release !== null && !isReleaseName(release) ? { error: 'INVALID_RELEASE' } : null
}

export const trackedOf = (ledger) => (ledger.deliveryReleases ?? []).filter(isReleaseName).sort(byNewestRelease)

const withoutSpan = ({ from, to, ...dims } = {}) => dims

// The options a delivery result is computed with: one release, no time span.
export const deliveryOptions = (options, release, extraPredicate = null) =>
  ({ ...options, release: release ?? undefined, filter: withoutSpan(options.filter), extraPredicate })

// /api/rows of a delivery metric: no ?release → the tab's default (the newest tracked release).
export const rowsOptions = (metric, options, ledger) => (isDeliveryMetric(metric)
  ? deliveryOptions(options, options.release ?? newestRelease(ledger.deliveryReleases ?? []))
  : options)

// kind and ai → a row predicate, or the name of the bad parameter.
const dimFilter = (params) => {
  const kind = params.get('kind')
  const ai = params.get('ai')
  if (kind && !KINDS.includes(kind)) return { error: 'INVALID_KIND' }
  if (ai && !Object.hasOwn(AI, ai)) return { error: 'INVALID_AI' }
  return { keep: (row) => (!kind || row.facts?.kind === kind) && (!ai || Boolean(row.facts?.aiTested) === AI[ai]) }
}

const deliveryRoute = ({ ledger, options, params }) => {
  const releases = trackedOf(ledger)
  const asked = params.get('release')
  if (asked !== null && !releases.includes(asked)) return reply(404, { error: 'UNTRACKED_RELEASE', release: asked, releases })
  const dims = dimFilter(params)
  if (dims.error) return reply(400, { error: 'INVALID_FILTER', errors: [dims.error] })
  const release = asked ?? releases[0] ?? null
  const releasePanel = releaseStates({ tracked: releases, rows: ledger.rows, receipts: ledger.receipts, asOf: options.asOf })
  if (release === null) return reply(200, { release: null, releases, releasePanel, metrics: [], features: [], meta: { asOf: options.asOf } })
  const opts = deliveryOptions(options, release, dims.keep)
  const keep = rowPredicate(opts.filter)
  return reply(200, {
    release, releases, releasePanel,
    metrics: DELIVERY_IDS.map((id) => computeOne(id, ledger.rows, opts)),
    features: deliveryFeatures(ledger.rows, release, (row) => keep(row) && dims.keep(row)),
    meta: { asOf: options.asOf },
  })
}

export const DELIVERY_ROUTES = Object.freeze({ '/api/delivery': deliveryRoute })
