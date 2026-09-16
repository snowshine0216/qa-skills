import { deriveOriginSourceObservations, projectSourceObservations } from '../projection/sourceObservations.mjs'
import { readInvestigationSnapshot } from '../investigation/write.mjs'
import { projectQuantitative } from '../projection/quantitative.mjs'
import { readCurrent } from '../refresh/pointer.mjs'
import { readReleaseBundle } from '../refresh/releaseBundle.mjs'
import { snapshotDir } from '../refresh/store.mjs'
import { createOriginHandlers } from './origins.mjs'
import { currentFrom, withPin } from './pin.mjs'

const LIST = '/api/investigation'
const DETAIL = /^\/api\/investigation\/([^/]+)$/

const parseUrl = (request) => new URL(request.url ?? '/', 'http://localhost')

const emptyInvestigation = () => ({
  hypotheses: null,
  findings: null,
  findingsArtifact: null,
  batch: null,
  contrasts: null,
  dossiers: [],
})

const dossiersOf = (bundle) => Array.isArray(bundle?.dossiers) ? bundle.dossiers : []
const findingsArtifactOf = (bundle) => bundle?.findingsArtifact ?? null

const observationState = (projected) => ({ status: projected.state, reason: projected.reason })

function listPayload(bundle, observations = null) {
  const quantitative = projectQuantitative({
    investigation: bundle,
    findings: bundle?.findings,
    dossiers: bundle?.dossiers,
    batch: bundle?.batch,
    sourceObservation: bundle?.sourceObservation,
    sourceObservations: bundle?.sourceObservations,
  }, findingsArtifactOf(bundle))
  const projected = observations ?? {
    rows: quantitative.sourceObservations,
    context: quantitative.sourceObservationContext,
    state: quantitative.sourceObservationState?.status,
    reason: quantitative.sourceObservationState?.reason,
  }
  return {
    batch: quantitative.investigation,
    findings: quantitative.findings,
    caseMechanisms: quantitative.caseMechanisms,
    claimReadiness: quantitative.claimReadiness,
    sourceObservations: projected.rows,
    sourceObservationContext: projected.context,
    sourceObservationState: observationState(projected),
    ...(bundle?.availability ? { availability: bundle.availability } : {}),
  }
}

const originGap = (reason = 'origin-acquisition-gap') => ({
  rows: [], context: null, state: 'no-input', reason,
})

async function originObservations(options) {
  const handlers = createOriginHandlers(options)
  const parsed = { scope: { kind: 'report-build', reportBuild: null }, filter: {}, context: null, key: null }
  const originList = await handlers.list(parsed)
  if (originList?.error) return originGap(originList.reason ?? originList.error)
  return deriveOriginSourceObservations(originList)
}

function selectedInvestigation(analytics, findingsArtifact, availability) {
  const investigation = analytics?.investigation ?? emptyInvestigation()
  return {
    ...emptyInvestigation(),
    ...investigation,
    sourceObservation: analytics?.sourceObservation ?? investigation.sourceObservation ?? null,
    findingsArtifact,
    availability,
  }
}

export function createPublishedInvestigationReaders({ outputRoot } = {}) {
  const load = async (release, bundleVersion, pinnedCurrent) => {
    const current = pinnedCurrent ?? (outputRoot ? await readCurrent(outputRoot) : null)
    if (!outputRoot || !current?.snapshotId) return emptyInvestigation()
    if (release) {
      if (!bundleVersion) return { ...emptyInvestigation(), availability: 'failed' }
      const bundle = await readReleaseBundle(
        snapshotDir(outputRoot, current.snapshotId), release, bundleVersion,
      )
      return selectedInvestigation(
        bundle.artifacts['analytics.json'],
        bundle.artifacts['findings.json'],
        bundle.availability,
      )
    }
    return readInvestigationSnapshot(snapshotDir(outputRoot, current.snapshotId))
  }
  return { readInvestigation: load }
}

function uniqueClaim(rows, requestedId) {
  const byFamily = (rows ?? []).filter((row) => row?.familyId === requestedId)
  if (byFamily.length > 1) return { error: 'investigation_ambiguous' }
  if (byFamily.length === 1) return { value: byFamily[0] }
  const byCase = (rows ?? []).filter((row) => row?.caseKey === requestedId)
  if (byCase.length > 1) return { error: 'investigation_ambiguous' }
  return { value: byCase[0] ?? null }
}

export function createInvestigationHandlers(options = {}) {
  const readInvestigation = options.readInvestigation ?? (async () => null)
  return Object.freeze({
    list: async (release, bundleVersion) => {
      if (release && !bundleVersion) return { error: 'stale_release_selection' }
      const current = await currentFrom(options)
      const bundle = await readInvestigation(release, bundleVersion, current) ?? {}
      if (release && bundle.availability && bundle.availability !== 'full-inventory') {
        return { error: 'stale_release_selection' }
      }
      const observations = release ? null : await originObservations(options)
      const fallback = release ? projectSourceObservations({
        sourceObservation: bundle.sourceObservation ?? bundle.investigation?.sourceObservation,
        sourceObservations: bundle.sourceObservations,
      }) : observations
      return withPin(listPayload(bundle, findingsArtifactOf(bundle) ? null : fallback), current)
    },
    detail: async (familyId, release, bundleVersion) => {
      if (release && !bundleVersion) return { error: 'stale_release_selection' }
      const current = await currentFrom(options)
      const bundle = await readInvestigation(release, bundleVersion, current) ?? {}
      if (release && bundle.availability && bundle.availability !== 'full-inventory') {
        return { error: 'stale_release_selection' }
      }
      const quantitative = projectQuantitative({
        investigation: bundle,
        findings: bundle.findings,
      }, findingsArtifactOf(bundle))
      const mechanism = uniqueClaim(quantitative.caseMechanisms, familyId)
      if (mechanism.error) return mechanism
      if (mechanism.value != null) return withPin(mechanism.value, current)
      const legacy = uniqueClaim(dossiersOf(bundle), familyId)
      if (legacy.error) return legacy
      if (legacy.value == null) return { error: 'investigation_missing' }
      return withPin(legacy.value, current)
    },
  })
}

export async function dispatchInvestigationRead(handlers, request) {
  if (request.method !== 'GET') return null
  const url = parseUrl(request)
  const release = url.searchParams.get('release') ?? undefined
  const bundleVersion = url.searchParams.get('bundleVersion') ?? undefined
  if (url.pathname === LIST) return handlers.list(release, bundleVersion)
  const detail = url.pathname.match(DETAIL)
  if (detail) return handlers.detail(decodeURIComponent(detail[1]), release, bundleVersion)
  return null
}
