import { readInvestigationSnapshot } from '../investigation/write.mjs'
import { projectQuantitative } from '../projection/quantitative.mjs'
import { readCurrent } from '../refresh/pointer.mjs'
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
  const load = async () => {
    const current = outputRoot ? await readCurrent(outputRoot) : null
    if (!outputRoot || !current?.snapshotId) return emptyInvestigation()
    return readInvestigationSnapshot(snapshotDir(outputRoot, current.snapshotId))
  }
  return { readInvestigation: load }
}

export function createInvestigationHandlers(options = {}) {
  const pin = async (payload) => withPin(payload, await currentFrom(options))
  const readInvestigation = options.readInvestigation ?? (async () => null)
  return Object.freeze({
    list: async () => pin(listPayload(await readInvestigation() ?? {})),
    detail: async (familyId) => {
      const bundle = await readInvestigation() ?? {}
      const dossier = dossiersOf(bundle).find((row) => row.familyId === familyId)
      if (dossier == null) return { error: 'investigation_missing' }
      return pin(dossier)
    },
  })
}

export async function dispatchInvestigationRead(handlers, request) {
  if (request.method !== 'GET') return null
  const url = parseUrl(request)
  if (url.pathname === LIST) return handlers.list()
  const detail = url.pathname.match(DETAIL)
  if (detail) return handlers.detail(decodeURIComponent(detail[1]))
  return null
}
