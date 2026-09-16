import { createHash } from 'node:crypto'
import { METRIC_IDS } from '../../../../../skills/customer-defect-trends/scripts/lib/analytics/schema.mjs'

const RELEASES = Object.freeze(['25.12', '25.11', '25.08'])
const sha = (value) => createHash('sha256').update(value).digest('hex')
const HASH = 'aa'.repeat(32)

function artifact(path, body) {
  const bytes = Buffer.from(typeof body === 'string' ? body : `${JSON.stringify(body)}\n`)
  return { path, bytes, sha256: sha(bytes) }
}

function rowOf(metricId, release, artifacts) {
  const deferred = metricId === 'customer-first-discovery-share'
  return {
    metricId, release, producerFunction: 'computeAnalytics', calculatorField: metricId,
    status: deferred ? 'deferred' : 'computed',
    readiness: {
      status: deferred ? 'deferred' : 'captured-complete',
      reason: deferred ? 'customer-first-discovery-deferred' : null,
    },
    sourceAttempts: deferred ? [] : [{
      receiptId: sha(`rcpt:${metricId}:${release}`), sourceKind: 'github-pr',
      digest: artifacts.source.sha256, status: 'captured', path: artifacts.source.path,
    }],
    fieldSourceDigests: { census: artifacts.source.sha256 },
    memberships: {
      numeratorIds: [`${release}:${metricId}:n`],
      denominatorIds: [`${release}:${metricId}:d`],
      digest: artifacts.members.sha256, path: artifacts.members.path,
    },
    apiPin: { path: artifacts.api.path, sha256: artifacts.api.sha256 },
    uiPin: { path: artifacts.ui.path, sha256: artifacts.ui.sha256 },
    bundlePin: { release, digest: artifacts.bundle.sha256 },
  }
}

export function completeStage5FulfillmentFixture() {
  const artifacts = []
  const fulfillmentRows = METRIC_IDS.flatMap((metricId) => RELEASES.map((release) => {
    const source = artifact(`sources/${release}/${metricId}.json`, { metricId, release, members: ['src'] })
    const members = artifact(`members/${release}/${metricId}.json`, {
      numeratorIds: [`${release}:${metricId}:n`], denominatorIds: [`${release}:${metricId}:d`],
    })
    const api = artifact(`api/${release}/${metricId}.json`, { metricId, release, pin: HASH })
    const ui = artifact(`ui/${release}/${metricId}.json`, { metricId, release, shown: 1 })
    const bundle = artifact(`bundles/${release}.json`, { release, digest: HASH })
    artifacts.push(source, members, api, ui, bundle)
    return rowOf(metricId, release, { source, members, api, ui, bundle })
  }))
  const eligibleMembers = artifact('comparisons/eligible-members.json', {
    n11: ['e-n11'], n10: ['e-n10'], n01: [], n00: ['e-n00a', 'e-n00b'],
  })
  artifacts.push(eligibleMembers)
  return {
    fulfillment: {
      schemaVersion: 'customer-defect-trends-stage5-fulfillment/v1',
      releases: [...RELEASES],
      fulfillmentRows,
      comparisons: [
        {
          familyId: 'hermetic-eligible', surface: 'Library-Report', eligibility: { status: 'eligible', reason: null },
          cells: { n11: { ids: ['e-n11'] }, n10: { ids: ['e-n10'] }, n01: { ids: [] }, n00: { ids: ['e-n00a', 'e-n00b'] } },
          exclusions: [{ id: 'immature', reason: 'immature' }],
          populationPath: eligibleMembers.path, populationDigest: eligibleMembers.sha256,
        },
        {
          familyId: 'release-incompatible', surface: 'Library-Dossier',
          eligibility: { status: 'not-evaluable', reason: 'inference-not-eligible' },
          uncertainty: { eligibility: { status: 'not-evaluable', reason: 'inference-not-eligible' } },
          cells: { n11: { ids: ['r-n11'] }, n10: { ids: ['r-n10'] }, n01: { ids: [] }, n00: { ids: ['r-n00'] } },
        },
      ],
      sourceAttempts: fulfillmentRows.flatMap((row) => row.sourceAttempts),
      limitations: [],
    },
    artifacts: new Map(artifacts.map((row) => [row.path, row])),
  }
}

export function stage5FulfillmentArtifact(fixture = completeStage5FulfillmentFixture()) {
  const path = 's5/fulfillment-receipt.json'
  const bytes = Buffer.from(`${JSON.stringify(fixture.fulfillment)}\n`)
  const sha256 = sha(bytes)
  return { fixture, path, bytes, sha256, artifacts: new Map([...fixture.artifacts, [path, { bytes, sha256 }]]) }
}

export function unattemptedFulfillmentArtifact(bundle) {
  const fulfillment = structuredClone(bundle.fixture.fulfillment)
  fulfillment.fulfillmentRows = fulfillment.fulfillmentRows.map((row) => row.metricId === 'released-change-volume' && row.release === '25.12'
    ? { ...row, readiness: { status: 'not-attempted', reason: 'not-attempted' }, sourceAttempts: [{ ...row.sourceAttempts[0], status: 'not-attempted' }] }
    : row)
  const bytes = Buffer.from(`${JSON.stringify(fulfillment)}\n`)
  const sha256 = sha(bytes)
  return { ...bundle, bytes, sha256, artifacts: new Map([...bundle.fixture.artifacts, [bundle.path, { bytes, sha256 }]]) }
}
