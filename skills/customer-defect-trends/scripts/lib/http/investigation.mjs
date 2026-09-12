import { readInvestigationSnapshot } from '../investigation/write.mjs'
import { projectQuantitative } from '../projection/quantitative.mjs'
import { readCurrent } from '../refresh/pointer.mjs'
import { readReleaseBundle } from '../refresh/releaseBundle.mjs'
import { snapshotDir } from '../refresh/store.mjs'
import { currentFrom, withPin } from './pin.mjs'

const LIST = '/api/investigation'
const DETAIL = /^\/api\/investigation\/([^/]+)$/

const parseUrl = (request) => new URL(request.url ?? '/', 'http://localhost')

const emptyInvestigation = () => ({
  hypotheses: null,
  findings: null,
  batch: null,
  contrasts: null,
  dossiers: [],
})

const dossiersOf = (bundle) => Array.isArray(bundle?.dossiers) ? bundle.dossiers : []

const listPayload = (bundle) => {
  const quantitative = projectQuantitative({
    investigation: bundle,
    findings: bundle?.findings,
    dossiers: bundle?.dossiers,
    batch: bundle?.batch,
  })
  return {
    batch: quantitative.investigation,
    findings: quantitative.findings,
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
      if (bundle.availability !== 'full-inventory') return { ...emptyInvestigation(), availability: bundle.availability }
      return bundle.artifacts['analytics.json']?.investigation ?? emptyInvestigation()
    }
    return readInvestigationSnapshot(snapshotDir(outputRoot, current.snapshotId))
  }
  return { readInvestigation: load }
}

export function createInvestigationHandlers(options = {}) {
  const readInvestigation = options.readInvestigation ?? (async () => null)
  return Object.freeze({
    list: async (release, bundleVersion) => {
      const current = await currentFrom(options)
      return withPin(listPayload(await readInvestigation(release, bundleVersion, current) ?? {}), current)
    },
    detail: async (familyId, release, bundleVersion) => {
      if (release && !bundleVersion) return { error: 'stale_release_selection' }
      const current = await currentFrom(options)
      const bundle = await readInvestigation(release, bundleVersion, current) ?? {}
      if (release && bundle.availability && bundle.availability !== 'full-inventory') {
        return { error: 'stale_release_selection' }
      }
      const dossier = dossiersOf(bundle).find((row) => row.familyId === familyId)
      if (dossier == null) return { error: 'investigation_missing' }
      return withPin(dossier, current)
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
