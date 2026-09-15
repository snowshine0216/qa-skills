const ISSUE_PATH = /^\/browse\/[A-Z][A-Z0-9]+-[A-Z0-9]+$/
const PR_PATH = /^\/([^/]+)\/([^/]+)\/pull\/(\d+)$/
const BLOB_PATH = /^\/([^/]+)\/([^/]+)\/blob\/([a-f0-9]{7,64})\/(.+)$/i
const HEX_OID = /^[a-f0-9]{7,64}$/i
const FILE_PROTO = /^file:/i
const WIN_PATH = /^[A-Za-z]:[\\/]/
const POSIX_PATH = /^(?:\/|\.\.?\/)/

const httpUrl = (value) => {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null
  } catch {
    return null
  }
}

const hostOf = (base) => {
  try { return new URL(base).host } catch { return '' }
}

function isPrivateLocator(locator) {
  if (typeof locator !== 'string' || locator === '') return false
  return FILE_PROTO.test(locator) || WIN_PATH.test(locator) || POSIX_PATH.test(locator)
}

function withheld() {
  return {
    locator: null,
    limitation: {
      code: 'evidence-locator-withheld',
      message: 'private or unapproved locator withheld',
      nodeId: null, receiptIds: [], nextAction: 'supply-approved-revision-url',
    },
  }
}

function issueLocator(url, jiraBrowseBase) {
  const host = hostOf(jiraBrowseBase)
  if (host === '' || url.host !== host || !ISSUE_PATH.test(url.pathname)) return null
  return `${url.origin}${url.pathname}`
}

function prLocator(url, hosts) {
  const match = url.pathname.match(PR_PATH)
  if (!hosts.includes(url.host) || match == null) return null
  return `https://${url.host}/${match[1]}/${match[2]}/pull/${match[3]}`
}

function revisionFor(evidence, fallback) {
  const identity = evidence.productIdentity
  if (evidence.role === 'removed' || evidence.role === 'base') return identity?.base ?? fallback
  if (evidence.role === 'head') return identity?.head ?? fallback
  if (evidence.role === 'merge') return identity?.merge ?? fallback
  return identity?.head ?? identity?.sourceRevision ?? fallback
}

function fileLocator(evidence, url, hosts) {
  const match = url.pathname.match(BLOB_PATH)
  if (!hosts.includes(url.host) || match == null) return null
  const identity = evidence.productIdentity
  const owner = identity?.owner ?? match[1]
  const repo = identity?.repo ?? match[2]
  const path = identity?.path ?? match[4]
  const revision = revisionFor(evidence, match[3])
  if (!owner || !repo || !path || !HEX_OID.test(revision ?? '')) return null
  return `https://${url.host}/${owner}/${repo}/blob/${revision}/${path}`
}

function projectLocator(evidence, { jiraBrowseBase, githubHosts }) {
  const locator = evidence.locator
  if (locator == null) return { locator: null, limitation: null }
  if (isPrivateLocator(locator)) return withheld()
  const url = httpUrl(locator)
  if (url == null) return withheld()
  if (evidence.kind === 'issue') {
    const next = issueLocator(url, jiraBrowseBase)
    return next ? { locator: next, limitation: null } : withheld()
  }
  if (evidence.kind === 'pull-request') {
    const next = prLocator(url, githubHosts)
    return next ? { locator: next, limitation: null } : withheld()
  }
  if (evidence.kind === 'file') {
    const next = fileLocator(evidence, url, githubHosts)
    return next ? { locator: next, limitation: null } : withheld()
  }
  return withheld()
}

const copyRow = (row) => ({
  ...row, evidenceIds: [...(row.evidenceIds ?? [])],
})

function projectNestedRow(row, limitations) {
  if (row == null || typeof row !== 'object') return row
  const next = { ...row }
  delete next.path
  delete next.content
  if (isPrivateLocator(row.locator)) {
    const withheldRow = withheld()
    limitations.push(withheldRow.limitation)
    next.locator = null
  }
  return next
}

function projectTestEvidence(testEvidence, limitations) {
  if (testEvidence == null) return testEvidence
  const next = { ...testEvidence }
  for (const key of ['plans', 'attempts', 'receipts', 'laterEvidence']) {
    if (Array.isArray(testEvidence[key])) {
      next[key] = testEvidence[key].map((row) => projectNestedRow(row, limitations))
    }
  }
  return next
}

export function projectCasePacket(packet = {}, options = {}) {
  const githubHosts = options.githubHosts ?? ['github.com']
  const jiraBrowseBase = options.jiraBrowseBase ?? ''
  const limitations = [...(packet.limitations ?? [])]
  const evidence = (packet.evidence ?? []).map((row) => {
    const projected = projectLocator(row, { jiraBrowseBase, githubHosts })
    if (projected.limitation) limitations.push(projected.limitation)
    return {
      ...row, locator: projected.locator,
      productIdentity: row.productIdentity == null ? null : { ...row.productIdentity },
    }
  })
  return {
    ...packet,
    nodes: (packet.nodes ?? []).map(copyRow),
    edges: (packet.edges ?? []).map(copyRow),
    evidence, limitations,
    testEvidence: projectTestEvidence(packet.testEvidence, limitations),
  }
}
