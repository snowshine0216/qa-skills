import { REPOSITORY } from '../pr/suggest.mjs'
const repositoryName = value => typeof value === 'string' && /^[\w.-]+\/[\w.-]+$/.test(value) ? value.toLowerCase() : null
function pullReference(value) {
  try {
    const url = new URL(value)
    const match = /^\/([^/]+)\/([^/]+)\/pull\/(\d+)\/?$/.exec(url.pathname)
    return { provider: url.hostname.toLowerCase(), pull: url.protocol === 'https:' && match ?
      { repository: `${match[1]}/${match[2]}`.toLowerCase(), number: match[3] } : null }
  } catch { return null }
}
export function prIdentity(item) {
  const metadata = item.metadata ?? {}
  const reference = pullReference(item.sourceRef) ?? pullReference(metadata.url)
  const explicitProvider = metadata.provider === 'github' ? 'github.com' : metadata.provider
  const explicitRepo = repositoryName(metadata.repository ?? metadata.repo)
  if ((metadata.repository ?? metadata.repo) != null && !explicitRepo) return null
  const acceptedSource = item.sourceId === 'automation-prs'
  const provider = explicitProvider ?? reference?.provider ?? (acceptedSource ? 'github.com' : null)
  if (provider !== 'github.com' || (reference && reference.provider !== provider)) return null
  const repository = reference?.pull?.repository ?? explicitRepo ?? (acceptedSource ? REPOSITORY : null)
  if (!repository || (explicitRepo && explicitRepo !== repository)) return null
  const prefix = [`${repository.split('/')[1]}#`, '#'].find(value => item.key?.startsWith(value))
  const keyNumber = prefix ? item.key.slice(prefix.length) : null
  const number = String(reference?.pull?.number ?? metadata.prNumber ?? metadata.number ?? keyNumber ?? '')
  const suppliedNumbers = [reference?.pull?.number, metadata.prNumber, metadata.number].filter(value => value != null).map(String)
  if (!/^\d+$/.test(number) || suppliedNumbers.some(value => value !== number)) return null
  return { provider, repository, number }
}
