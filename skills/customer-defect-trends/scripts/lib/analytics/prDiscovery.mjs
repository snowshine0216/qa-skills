import { adfToText } from '../../../../../lib/jira/adf.mjs'
import { releaseCohortId } from './releaseCohort.mjs'

const DEFAULT_OWNERS = Object.freeze(['mstr-kiai'])
const PR_URL_RE = /https:\/\/github\.com\/([^/\s?#]+)\/([^/\s?#]+)\/pull\/(\d+)/g

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function titleMatchesIssueKey(title, key) {
  if (typeof title !== 'string' || typeof key !== 'string' || key === '') return false
  return new RegExp(`^${escapeRegExp(key)}[;:]`).test(title)
}

const ownersOf = (owners) => (
  Array.isArray(owners) && owners.length > 0 ? owners : DEFAULT_OWNERS
)

const hitOwner = (hit) => {
  if (typeof hit?.owner === 'string' && hit.owner !== '') return hit.owner
  const nameWithOwner = hit?.repository?.nameWithOwner
  if (typeof nameWithOwner === 'string' && nameWithOwner.includes('/')) {
    return nameWithOwner.slice(0, nameWithOwner.indexOf('/'))
  }
  const login = hit?.repository?.owner?.login
  return typeof login === 'string' ? login : ''
}

export function filterSearchHits(hits, { key, owners } = {}) {
  const allowed = new Set(ownersOf(owners))
  return (Array.isArray(hits) ? hits : []).filter((hit) => (
    titleMatchesIssueKey(hit?.title, key) && allowed.has(hitOwner(hit))
  ))
}

const canonicalPr = (owner, repo, number) => ({
  url: `https://github.com/${owner}/${repo}/pull/${number}`,
  owner,
  repo,
  number,
})

export function parseGithubPrUrl(value) {
  const match = String(value ?? '').match(/^https:\/\/github\.com\/([^/\s?#]+)\/([^/\s?#]+)\/pull\/(\d+)(?:[/?#].*)?$/)
  if (!match) return null
  return canonicalPr(match[1], match[2], Number(match[3]))
}

const prsFromText = (text) => {
  if (typeof text !== 'string' || text === '') return []
  return [...text.matchAll(PR_URL_RE)].map((match) => canonicalPr(match[1], match[2], Number(match[3])))
}

const adfHrefs = (node) => {
  if (!node || typeof node !== 'object') return []
  const hrefs = (node.marks ?? [])
    .map((mark) => mark?.attrs?.href)
    .filter((href) => typeof href === 'string')
  return [...hrefs, ...(node.content ?? []).flatMap(adfHrefs)]
}

const commentTexts = (comment) => {
  if (comment == null) return []
  if (typeof comment === 'string') return [comment]
  if (typeof comment.bodyText === 'string') return [comment.bodyText]
  if (typeof comment.body === 'string') return [comment.body]
  if (comment.body && typeof comment.body === 'object') {
    return [adfToText(comment.body), ...adfHrefs(comment.body)]
  }
  return []
}

export function uniquePrs(prs) {
  return (Array.isArray(prs) ? prs : []).reduce((acc, row) => {
    if (!row?.owner || !row?.repo || !Number.isInteger(row.number)) return acc
    const id = `${row.owner}/${row.repo}#${row.number}`
    if (acc.seen.has(id)) return acc
    return { seen: new Set([...acc.seen, id]), rows: [...acc.rows, canonicalPr(row.owner, row.repo, row.number)] }
  }, { seen: new Set(), rows: [] }).rows
}

export function extractPrsFromComments(comments) {
  const list = comments == null ? [] : comments
  return uniquePrs((Array.isArray(list) ? list : []).flatMap((comment) =>
    commentTexts(comment).flatMap(prsFromText),
  ))
}

const hitToPr = (hit) => {
  const fromUrl = parseGithubPrUrl(hit?.url)
  if (fromUrl) return fromUrl
  const owner = hitOwner(hit)
  const nameWithOwner = hit?.repository?.nameWithOwner
  const repo = typeof nameWithOwner === 'string' && nameWithOwner.includes('/')
    ? nameWithOwner.slice(nameWithOwner.indexOf('/') + 1)
    : hit?.repo
  const number = Number(hit?.number)
  if (!owner || !repo || !Number.isInteger(number)) return null
  return canonicalPr(owner, repo, number)
}

export function discoverFeaturePrs({ comments, searchHits, key, owners } = {}) {
  const fromSearch = filterSearchHits(searchHits, { key, owners }).map(hitToPr).filter(Boolean)
  return uniquePrs([...extractPrsFromComments(comments), ...fromSearch])
}

const featureKeyOf = (feature) => feature?.key ?? feature?.featureKey ?? ''

export function releasePrsSidecar({ release, features, storiesByFeature, prsByFeature } = {}) {
  return {
    release,
    cohortId: releaseCohortId(release),
    features: (Array.isArray(features) ? features : [])
      .map(featureKeyOf)
      .filter(Boolean)
      .map((key) => ({
        key,
        storyKeys: [...(storiesByFeature?.[key] ?? [])],
        prs: [...(prsByFeature?.[key] ?? [])],
      })),
  }
}
