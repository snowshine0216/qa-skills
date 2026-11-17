// mojojs route: fingerprint each PR-changed source file the Library serves.
import { MOJO_SOURCE_PREFIX } from './routes.mjs'
import { distinctiveTokens, fileFingerprint, prFingerprint } from './fingerprint.mjs'

const METHOD = 'fingerprint'

const encodePath = (path) => path.split('/').map(encodeURIComponent).join('/')

export const servedUrl = (libraryUrl, filename) =>
  `${libraryUrl}/javascript/mojo/js/source/${encodePath(filename.slice(MOJO_SOURCE_PREFIX.length))}`

const isServedSource = (file) => file.filename.startsWith(MOJO_SOURCE_PREFIX) && file.status !== 'removed'

function fileEvidence(file, { pr, merge, target, deps }) {
  const path = file.filename.slice(MOJO_SOURCE_PREFIX.length)
  const url = servedUrl(target.libraryUrl, file.filename)
  const served = deps.served(url, target.proxy)
  if (served.status === 404 && file.status === 'added') {
    return { path, url, verdict: 'not-included', servedStatus: 404, counts: [] }
  }
  if (served.status !== 200) throw new Error(`served ${url} returned HTTP ${served.status}`)
  const mergeBlob = deps.github.fileAtRef(pr.repoFull, file.filename, merge.mergeSha)
  const tokens = distinctiveTokens(file.patch)
  const { verdict, counts } = fileFingerprint({ tokens, served: served.body, merge: mergeBlob })
  return { path, url, verdict, counts }
}

const unknown = (reason) => ({ method: METHOD, verdict: 'unknown', evidence: {}, reason })

export async function evaluateMojo(input) {
  const { pr, target, deps } = input
  if (!target.libraryUrl) return unknown('mojojs fingerprint needs --env with QA_ENV_<SLOT>_LIBRARY_URL')
  const sources = deps.github.prFiles(pr.repoFull, pr.number).filter(isServedSource)
  if (sources.length === 0) return unknown(`PR changes no served file under ${MOJO_SOURCE_PREFIX}`)
  const files = sources.map((file) => fileEvidence(file, input))
  const verdict = prFingerprint(files.map((f) => f.verdict))
  return {
    method: METHOD,
    verdict,
    evidence: { libraryUrl: target.libraryUrl, webDossierTag: await target.tagFor('web-dossier'), files },
    ...(verdict === 'unknown' ? { reason: unknownFilesReason(files) } : {}),
  }
}

function unknownFilesReason(files) {
  const paths = files.filter((f) => f.verdict === 'unknown').map((f) => f.path)
  return `no fingerprint for ${paths.join(', ')} (no patch, or no distinctive code token in the merge file)`
}
