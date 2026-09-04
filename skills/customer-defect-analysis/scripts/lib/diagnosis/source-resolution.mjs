import { relative, resolve } from 'node:path'

function safeBasename(value) {
  return typeof value === 'string' && /^(?!\.{1,2}$)[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(value)
}

function approvedUrl(value, approvedHosts) {
  try {
    const url = new URL(value)
    const path = url.pathname.replace(/^\//, '').replace(/\.git$/, '')
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash
      && approvedHosts.includes(url.hostname.toLowerCase())
      && /^[^/]+\/[^/]+$/.test(path)
  } catch {
    return false
  }
}

function urlSlug(value) {
  try {
    return new URL(value).pathname.replace(/^.*\//, '').replace(/\.git$/, '')
  } catch {
    return ''
  }
}

function validLocator(entry) {
  if (typeof entry !== 'string' || entry.startsWith('/')) return false
  const segments = entry.split('/')
  return segments.every((segment) => segment && segment !== '.' && segment !== '..')
    && /^(?:(?:ticket|analysis|diff|src|requirements)\/[\w./-]+|[\w.-]+\.json)$/.test(entry)
}

function hasProvenance(item) {
  return Array.isArray(item.evidence) && item.evidence.length > 0
    && item.evidence.every(validLocator)
}

function destinationWithinRoot(repositoryRoot, repository) {
  const root = resolve(repositoryRoot)
  const destination = resolve(root, repository)
  const relation = relative(root, destination)
  return relation && !relation.startsWith('..') ? destination : null
}

function repositories(evidence, approvedHosts, repositoryRoot) {
  const keyed = new Map()
  for (const item of evidence ?? []) {
    if (!safeBasename(item?.repository) || item.repository !== urlSlug(item?.url) || !approvedUrl(item?.url, approvedHosts) || !hasProvenance(item)) continue
    const path = destinationWithinRoot(repositoryRoot, item.repository)
    if (path) keyed.set(`${item.repository}\u0000${item.url}`, { ...item, path })
  }
  return [...keyed.values()]
}

export function resolveSourceRepository({ repositoryRoot, localDirectories, evidence, approvedHosts = ['github.com'] }) {
  const candidates = repositories(evidence, approvedHosts, repositoryRoot)
  const local = new Set(localDirectories ?? [])
  const localMatch = candidates.find(({ repository }) => local.has(repository))
  if (localMatch) return { status: 'local', repository: localMatch.repository, path: localMatch.path, url: localMatch.url }
  if (candidates.length === 1) {
    const [candidate] = candidates
    return { status: 'clone-required', repository: candidate.repository, path: candidate.path, url: candidate.url }
  }
  return { status: 'unresolved', nextStep: 'Clarify one evidence-backed repository URL before cloning source.' }
}
