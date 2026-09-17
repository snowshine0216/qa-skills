import { createHash } from 'node:crypto'
import { expect } from '@playwright/test'

const sha256 = value => createHash('sha256').update(value).digest('hex')
export const JOURNEY_IDS = Object.freeze([
  'J-END-01', 'J-END-02', 'J-END-03', 'J-END-04',
  'J-END-05', 'J-END-06', 'J-END-07', 'J-END-08',
])
export const FIXTURE_EARLIER = Object.freeze([
  'BCDA-8111', 'BCDA-8112', 'BCDA-9507', 'BCED-4705', 'BCIN-6936', 'BCIN-6968',
])
const statusValue = value => value?.status ?? value?.collection
  ?? value?.availability ?? value?.acquisition ?? value?.placeholder

const observedStatus = (value, collected = false) => {
  const explicit = statusValue(value?.readiness) ?? statusValue(value)
  if (explicit) return explicit
  return collected ? 'captured' : 'unknown'
}

const reasonOf = value => value?.reason ?? value?.readiness?.reason ?? null
const observation = (source, status, value) => ({
  source,
  status,
  ...(reasonOf(value) ? { reason: reasonOf(value) } : {}),
})

export function buildJourneyUrl(base, params = {}) {
  const destination = new URL('/', base)
  for (const [key, value] of Object.entries(params)) {
    if (value != null) destination.searchParams.set(key, value)
  }
  return destination.href
}

export function assertCanonicalRelease(page) {
  return Promise.all([
    expect(page).toHaveURL(/release=/),
    expect(page).not.toHaveURL(/featureRelease=/),
  ])
}

async function responseJson(response, path, optional) {
  if (response.ok()) return response.json()
  if (optional && response.status() === 404) {
    return { status: 'not-collected', reason: 'endpoint-not-found', httpStatus: 404, path }
  }
  throw new Error(`GET ${path} failed: ${response.status()}`)
}

export function createStage7Readers(page, base) {
  const get = path => page.request.get(new URL(path, base).href)
  return {
    readJson: async path => responseJson(await get(path), path, false),
    readOptionalJson: async path => responseJson(await get(path), path, true),
    readText: async path => {
      const response = await get(path)
      if (!response.ok()) throw new Error(`GET ${path} failed: ${response.status()}`)
      return response.text()
    },
  }
}

const membersPath = origins => `/api/origins/members?${new URLSearchParams({
  reportBuild: '25.12', bucket: 'earlier-release', context: JSON.stringify(origins.context),
})}`

async function readSources(readJson, readOptionalJson) {
  const manager = await readJson('/api/manager?release=25.12')
  const origins = await readJson('/api/origins?reportBuild=25.12')
  const cases = await readOptionalJson('/api/cases?reportBuild=25.12')
  const version = manager?.bundleVersion
  const earlierReleaseMembers = origins?.context && observedStatus(origins) !== 'not-collected'
    ? await readOptionalJson(membersPath(origins))
    : { status: 'not-collected', reason: 'origins-not-collected', attempted: false }
  const coverageMetric = version == null
    ? { status: 'not-collected', reason: 'bundle-version-not-collected', attempted: false }
    : await readOptionalJson(
    `/api/metrics/behavioral-plan-coverage?release=25.12&bundleVersion=${encodeURIComponent(version)}`,
  )
  const investigation = version == null
    ? { status: 'not-collected', reason: 'bundle-version-not-collected', attempted: false }
    : await readOptionalJson(
    `/api/investigation?release=25.12&bundleVersion=${encodeURIComponent(version)}`,
  )
  return {
    manager, origins, cases, earlierReleaseMembers, coverageMetric, investigation,
    prevention: manager?.evidence?.prevention ?? manager?.analytics?.prevention ?? null,
  }
}

const collectionStatus = (readiness, rows) => observedStatus(readiness, (rows?.length ?? 0) > 0)
const countedStatus = (value, count) => {
  const explicit = observedStatus(value)
  if (explicit !== 'unknown') return explicit
  return Number.isFinite(count) ? 'captured' : 'not-collected'
}

function sourceObservations(api) {
  const readiness = api.investigation?.claimReadiness ?? api.investigation?.readiness ?? {}
  const investigationLimit = observedStatus(api.investigation) === 'not-collected'
    ? api.investigation : null
  return [
    observation('origins', countedStatus(api.origins, api.origins?.counts?.population), api.origins),
    observation('origins.earlier-release-members', countedStatus(
      api.earlierReleaseMembers, api.earlierReleaseMembers?.count,
    ), api.earlierReleaseMembers),
    observation('cases', countedStatus(api.cases, api.cases?.count), api.cases),
    observation('metrics.behavioral-plan-coverage', observedStatus(
      api.coverageMetric, Boolean(api.coverageMetric?.denominator ?? api.coverageMetric?.membership),
    ), api.coverageMetric),
    observation('findings.sourceObservations', collectionStatus(
      readiness.sourceObservations ?? investigationLimit, api.investigation?.sourceObservations,
    ), readiness.sourceObservations ?? investigationLimit),
    observation('findings.associations', collectionStatus(
      readiness.associations ?? investigationLimit, api.investigation?.findings,
    ), readiness.associations ?? investigationLimit),
    observation('findings.caseMechanisms', collectionStatus(
      readiness.caseMechanisms ?? investigationLimit, api.investigation?.caseMechanisms,
    ), readiness.caseMechanisms ?? investigationLimit),
    observation('prevention', observedStatus(
      api.prevention, api.prevention != null,
    ), api.prevention),
  ]
}

export async function collectStage7JourneyEvidence({
  journeyId, captureMode, targetUrl, readJson, readOptionalJson = readJson, readText,
}) {
  const [api, indexText] = await Promise.all([readSources(readJson, readOptionalJson), readText('/')])
  const manager = api.manager ?? {}
  const candidateRevision = manager.candidateRevision ?? null
  const identityObservation = {
    staticSha: sha256(indexText),
    snapshotId: manager.snapshotId ?? null,
    bundleVersion: manager.bundleVersion ?? null,
    reviewRevision: manager.reviewRevision ?? null,
    candidateRevision,
    status: candidateRevision == null ? 'not-collected' : 'captured',
  }
  return {
    schema: 'cdt-stage7-journey-evidence/v1',
    journeyId,
    captureMode,
    targetUrl,
    api,
    observations: sourceObservations(api),
    identityObservation,
  }
}

export async function attachStage7JourneyEvidence(testInfo, evidence) {
  const attach = (name, value) => testInfo.attach(name, {
    body: Buffer.from(`${JSON.stringify(value, null, 2)}\n`),
    contentType: 'application/json',
  })
  await attach('stage7-journey-evidence', evidence)
  await attach('stage7-served-identity', {
    schema: 'cdt-stage7-served-identity/v1', ...evidence.identityObservation,
  })
}

export const statusOf = (evidence, source) => evidence.observations
  .find(row => row.source === source)?.status ?? 'unknown'
