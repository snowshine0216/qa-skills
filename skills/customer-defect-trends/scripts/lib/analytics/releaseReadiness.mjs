import {
  LEGACY_RELEASE_BUNDLE_SCHEMA_VERSION,
  RELEASE_BUNDLE_SCHEMA_VERSION,
  RELEASE_BUNDLE_V3_SCHEMA_VERSION,
  validateReleaseBundleManifest,
} from './releaseBundle.mjs'

const FULL_SCHEMAS = new Set([
  LEGACY_RELEASE_BUNDLE_SCHEMA_VERSION,
  RELEASE_BUNDLE_SCHEMA_VERSION,
  RELEASE_BUNDLE_V3_SCHEMA_VERSION,
])

export function unavailableReleaseReadiness({
  inventoryReason,
  metricsReason = 'inventory-or-analytics-certification-incomplete',
  certified = false,
}) {
  return {
    inventory: { readable: false, certified, reason: inventoryReason },
    metrics: { readable: false, reason: metricsReason },
  }
}

const fullReadiness = () => ({
  inventory: { readable: true, certified: true, reason: null },
  metrics: { readable: true, reason: null },
})

function v3CapturedReadiness(bundle) {
  const features = bundle.inventory.features
  return {
    inventory: {
      readable: true,
      certified: false,
      reason: features.reason ?? 'inventory-certification-incomplete',
    },
    metrics: { readable: false, reason: 'inventory-or-analytics-certification-incomplete' },
  }
}

function manifestValid(bundle) {
  return bundle?.manifest != null
    && validateReleaseBundleManifest(bundle.manifest, bundle.artifacts).valid
}

export function releaseReadiness(bundle = {}) {
  if (!manifestValid(bundle)) {
    return unavailableReleaseReadiness({
      inventoryReason: 'invalid-release-bundle',
      metricsReason: 'invalid-release-bundle',
    })
  }
  const manifest = bundle.manifest
  if (manifest.availability === 'full-inventory' && FULL_SCHEMAS.has(manifest.schemaVersion)) {
    return fullReadiness()
  }
  if (manifest.availability === 'partial'
    && manifest.schemaVersion === RELEASE_BUNDLE_V3_SCHEMA_VERSION
    && manifest.inventory?.features?.status === 'captured') {
    return v3CapturedReadiness(manifest)
  }
  if (['failed', 'stale', 'not-collected', 'lineage-only'].includes(manifest.availability)) {
    return unavailableReleaseReadiness({ inventoryReason: manifest.availability })
  }
  return unavailableReleaseReadiness({ inventoryReason: 'legacy-query-receipt-missing' })
}

export const readableInventory = (bundle) => releaseReadiness(bundle).inventory.readable
export const readableMetrics = (bundle) => releaseReadiness(bundle).metrics.readable
