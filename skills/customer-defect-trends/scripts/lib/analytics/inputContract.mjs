import { canonicalJson } from '../classification/digest.mjs'
import { freezeDeep } from '../evidence/coverageCellIdentity.mjs'
import { sha256Hex } from '../evidence/identity.mjs'
import { selectMatureMembers } from './cohorts.mjs'
import { METRIC_DEFINITION_VERSION } from './schema.mjs'

export const ANALYTICS_INPUT_SCHEMA = 'customer-defect-trends-analytics-input/v1'

function listed(value) {
  return Array.isArray(value) ? value : []
}

function asList(value) {
  if (value == null) return []
  return Array.isArray(value) ? value : [value]
}

function uniqueKeys(rows) {
  return [...new Set(rows.map((row) => canonicalJson(row)))]
}

function productIdentities(input) {
  return asList(input.productScope).flatMap((scope) => {
    if (scope == null) return []
    if (scope.artifact != null || scope.component != null || scope.product != null) {
      return [{
        product: scope.product ?? null,
        component: scope.component ?? scope.artifact?.component ?? null,
        artifact: scope.artifact ?? null,
      }]
    }
    return asList(scope.artifacts)
  })
}

function windowIdentities(input) {
  const anchors = listed(input.windowAnchors)
  if (anchors.length > 0) {
    return anchors.map((row) => ({
      days: row.days ?? row.windowDays ?? null,
      asOf: row.asOf ?? null,
      timeAnchor: row.timeAnchor ?? input.timeAnchor ?? null,
    }))
  }
  const window = input.window ?? input.observationWindow ?? {}
  return [{
    days: window.days ?? input.windowDays ?? null,
    asOf: window.asOf ?? input.asOf ?? null,
    timeAnchor: window.timeAnchor ?? input.timeAnchor ?? null,
  }]
}

function changeRows(input) {
  return Array.isArray(input.census?.changes) ? input.census.changes : listed(input.changes)
}

function conflictIdentities(rows) {
  const keysById = rows.reduce((groups, row) => {
    const id = row?.changeId
    if (!id) return groups
    return { ...groups, [id]: [...(groups[id] ?? []), canonicalJson(row)] }
  }, {})
  return Object.entries(keysById)
    .filter(([, keys]) => new Set(keys).size > 1)
    .map(([id]) => id)
}

function maturityExclusions(input) {
  const window = input.window ?? {}
  const asOf = window.asOf ?? input.asOf ?? null
  const windowDays = window.days ?? input.windowDays ?? 90
  const rows = changeRows(input)
  const units = rows.map((row) => ({
    id: row.changeId,
    deliveredAt: row.deliveredAt,
    observedThrough: row.observedThrough ?? null,
    outcomeSourcesComplete: row.outcomeSourcesComplete === true,
    attribution: row.attribution ?? 'none',
  }))
  const { unresolved } = selectMatureMembers({ units, windowDays, asOf })
  const ids = [...new Set(unresolved
    .filter((row) => rows.some((item) => item.changeId === row.id && item.observedThrough == null))
    .map((row) => row.id))]
  if (ids.length === 0) return []
  return [{ kind: 'maturity', reason: 'missing-observedThrough', ids }]
}

function scopeMaterial(input) {
  return {
    populationPolicy: input.populationPolicy ?? null,
    product: productIdentities(input),
    surfacePolicy: input.surfacePolicy ?? null,
    surfaceMemberships: listed(input.surfaceMemberships),
    window: windowIdentities(input),
    definitionVersion: input.definitionVersion ?? METRIC_DEFINITION_VERSION,
  }
}

function scopeExclusions(products, windows) {
  return [
    ...(uniqueKeys(products).length > 1 ? [{ kind: 'scope', reason: 'mixed-product-artifact' }] : []),
    ...(uniqueKeys(windows).length > 1 ? [{ kind: 'scope', reason: 'mixed-window-anchor' }] : []),
  ]
}

export function buildMetricScope(input = {}) {
  const products = productIdentities(input)
  const windows = windowIdentities(input)
  const conflicts = conflictIdentities(changeRows(input))
  const eligible = uniqueKeys(products).length <= 1
    && uniqueKeys(windows).length <= 1
    && conflicts.length === 0
  const material = scopeMaterial(input)
  return freezeDeep({
    scopeDigest: sha256Hex(canonicalJson(material)),
    eligible,
    material,
  })
}

export function validateAnalyticsInput(input = {}) {
  const products = productIdentities(input)
  const windows = windowIdentities(input)
  const conflicts = conflictIdentities(changeRows(input))
  const scope = buildMetricScope(input)
  const missingRequirements = conflicts.map((identity) => ({
    reason: 'conflict',
    identity,
    fieldPath: 'census.changes',
    population: [identity],
  }))
  return freezeDeep({
    input: {
      schemaVersion: input.schemaVersion ?? ANALYTICS_INPUT_SCHEMA,
      scopeDigest: scope.scopeDigest,
      eligibleScope: scope.eligible ? { scopeDigest: scope.scopeDigest } : null,
      requestedRatio: input.requestedRatio ?? null,
    },
    exclusions: [...scopeExclusions(products, windows), ...maturityExclusions(input)],
    missingRequirements,
  })
}
