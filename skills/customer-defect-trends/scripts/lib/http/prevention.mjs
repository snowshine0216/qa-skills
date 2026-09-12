import { projectQuantitative } from '../projection/quantitative.mjs'
import { recommendDecision } from '../prevention/recommend.mjs'
import { listQueue } from '../prevention/trial.mjs'
import { readPreventionSnapshot } from '../prevention/write.mjs'
import { readCurrent } from '../refresh/pointer.mjs'
import { readReleaseBundle } from '../refresh/releaseBundle.mjs'
import { snapshotDir } from '../refresh/store.mjs'
import { currentFrom, withPin } from './pin.mjs'

const LIST = '/api/prevention'
const DETAIL = /^\/api\/prevention\/([^/]+)$/

const parseUrl = (request) => new URL(request.url ?? '/', 'http://localhost')

const emptyPrevention = () => ({
  actions: null,
  trials: null,
  evaluations: null,
  metrics: null,
  dossiers: [],
})

const actionsOf = (bundle) => Array.isArray(bundle?.actions) ? bundle.actions : []
const dossiersOf = (bundle) => Array.isArray(bundle?.dossiers) ? bundle.dossiers : []

const queueOf = (bundle) => bundle?.trials ?? bundle?.trial ?? listQueue({ actions: actionsOf(bundle) })

const recommendationOf = (bundle, action) => recommendDecision({
  action,
  queue: queueOf(bundle),
  verification: action?.verification,
  adoption: action?.adoption ?? bundle?.adoption,
  outcomes: action?.outcomes ?? bundle?.outcomes,
  costs: action?.costs ?? bundle?.costs,
  budget: action?.budget ?? bundle?.budget,
})

const listPayload = (bundle) => {
  const prevention = projectQuantitative({ prevention: bundle ?? {} }).prevention
  return {
    trial: prevention?.trial ?? { activeId: null, backlogIds: [] },
    metrics: prevention?.metrics ?? [],
    recommendations: prevention?.recommendations ?? [],
    automaticReleaseClearance: false,
  }
}

export function createPublishedPreventionReaders({ outputRoot } = {}) {
  const load = async (release, bundleVersion, pinnedCurrent) => {
    const current = pinnedCurrent ?? (outputRoot ? await readCurrent(outputRoot) : null)
    if (!outputRoot || !current?.snapshotId) return emptyPrevention()
    if (release) {
      if (!bundleVersion) return { ...emptyPrevention(), availability: 'failed' }
      const bundle = await readReleaseBundle(
        snapshotDir(outputRoot, current.snapshotId), release, bundleVersion,
      )
      if (bundle.availability !== 'full-inventory') return { ...emptyPrevention(), availability: bundle.availability }
      return bundle.artifacts['analytics.json']?.prevention ?? emptyPrevention()
    }
    return readPreventionSnapshot(snapshotDir(outputRoot, current.snapshotId))
  }
  return { readPrevention: load }
}

export function createPreventionHandlers(options = {}) {
  const readPrevention = options.readPrevention ?? (async () => null)
  return Object.freeze({
    list: async (release, bundleVersion) => {
      const current = await currentFrom(options)
      return withPin(listPayload(await readPrevention(release, bundleVersion, current) ?? {}), current)
    },
    detail: async (actionId, release, bundleVersion) => {
      if (release && !bundleVersion) return { error: 'stale_release_selection' }
      const current = await currentFrom(options)
      const bundle = await readPrevention(release, bundleVersion, current) ?? {}
      if (release && bundle.availability && bundle.availability !== 'full-inventory') {
        return { error: 'stale_release_selection' }
      }
      const action = actionsOf(bundle).find((row) => row.actionId === actionId)
      const dossier = dossiersOf(bundle).find((row) => row.actionId === actionId)
      if (action == null && dossier == null) return { error: 'prevention_missing' }
      return withPin({
        ...(dossier ?? {}),
        actionId,
        recommendation: recommendationOf(bundle, action ?? { actionId, ...dossier }),
      }, current)
    },
  })
}

export async function dispatchPreventionRead(handlers, request) {
  if (request.method !== 'GET') return null
  const url = parseUrl(request)
  const release = url.searchParams.get('release') ?? undefined
  const bundleVersion = url.searchParams.get('bundleVersion') ?? undefined
  if (url.pathname === LIST) return handlers.list(release, bundleVersion)
  const detail = url.pathname.match(DETAIL)
  if (detail) return handlers.detail(decodeURIComponent(detail[1]), release, bundleVersion)
  return null
}
