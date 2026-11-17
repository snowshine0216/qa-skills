// Pure: PR URL parsing and the repository -> deployed-evidence route table.

export const MOJO_SOURCE_PREFIX = 'production/code/mojo/js/source/'

const PR_URL = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/pull\/(\d+)(?:[/?#].*)?$/

const ROUTES = Object.freeze({
  'mstr-kiai/server': { method: 'sha', kind: 'image', image: 'iserver', gitRepo: 'mstr-kiai/server' },
  'mstr-kiai/web-dossier': { method: 'sha', kind: 'image', image: 'web-dossier', gitRepo: 'mstr-kiai/web-dossier' },
  'mstr-kiai/biweb': { method: 'sha', kind: 'image', image: 'biweb', gitRepo: 'mstr-kiai/biweb' },
  'mstr-modules/react-report-editor': { method: 'sha', kind: 'rre', image: 'web-dossier', gitRepo: 'mstr-kiai/web-dossier' },
  'mstr-kiai/mojojs': { method: 'fingerprint', kind: 'mojo', image: 'web-dossier' },
  'mstr-kiai/dossier-mobile': { method: 'sha', kind: 'ios', mobile: true },
})

const isSafeSegment = (segment) => !/^\.+$/.test(segment)

export function parsePrUrl(url) {
  const m = String(url).match(PR_URL)
  if (!m) return null
  const [, owner, repo, number] = m
  if (!isSafeSegment(owner) || !isSafeSegment(repo)) return null
  return { url, owner, repo, repoFull: `${owner}/${repo}`, number: Number(number) }
}

export function routeFor(repoFull) {
  const route = ROUTES[repoFull]
  return route ? { ...route } : { method: 'unknown', kind: 'none' }
}
