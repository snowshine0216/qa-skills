import { isAggregatePlaceholder } from '../delivery/churn.mjs'

const prUrl = (host, owner, repo, number) => `https://${host}/${owner}/${repo}/pull/${number}`
const unique = (values) => [...new Set(values)]
const prKey = (pr) => `${pr.host}/${pr.owner}/${pr.repo}#${pr.number}`
const samePr = (left, right) => prKey(left) === prKey(right)
const ROLES = ['introducing', 'fixing', 'exposing']

export function canonicalPrIdentity({ host, owner, repo, number }) {
  const resolvedHost = host ?? 'github.com'
  return Object.freeze({
    host: resolvedHost, owner, repo, number,
    url: prUrl(resolvedHost, owner, repo, number),
  })
}

export function prIdentityFromCapturedUrl(value) {
  if (typeof value !== 'string' || !value.startsWith('https://')) return null
  try {
    const url = new URL(value)
    const match = url.pathname.match(/^\/([^/]+)\/([^/]+)\/pull\/(\d+)$/)
    if (url.protocol !== 'https:' || match == null) return null
    return canonicalPrIdentity({
      host: url.host, owner: match[1], repo: match[2], number: Number(match[3]),
    })
  } catch {
    return null
  }
}

export function pullRequestEvidenceFromCaptured(prs) {
  return (Array.isArray(prs) ? prs : []).flatMap((pr) => {
    const identity = canonicalPrIdentity(pr)
    if (!identity.url.startsWith('https://')) return []
    const code = buildCodeEvidence({ pr: identity })
    const role = code.role.role === 'fixing' ? 'fixing' : 'unknown'
    return [Object.freeze({
      id: `pull-request:${identity.owner}/${identity.repo}#${identity.number}`,
      kind: 'pull-request',
      locator: identity.url,
      role,
    })]
  })
}

function resolveRole({ relations, pr, diff }) {
  const revision = diff?.revisions?.head ?? diff?.revisions?.merge ?? null
  const matched = (Array.isArray(relations) ? relations : []).filter((rel) => (
    ROLES.includes(rel.role) && Array.isArray(rel.evidenceIds) && rel.evidenceIds.length > 0
    && samePr(canonicalPrIdentity({ host: rel.pr?.host ?? pr.host, ...rel.pr }), canonicalPrIdentity(pr))
    && (rel.revision == null || revision == null || rel.revision === revision)
  ))
  if (matched.length === 0) {
    return { role: 'unknown', status: 'unknown', evidenceIds: [], reason: 'role-not-captured' }
  }
  const roles = unique(matched.map((rel) => rel.role))
  const evidenceIds = matched.flatMap((rel) => rel.evidenceIds)
  if (roles.length > 1) {
    return { role: 'unknown', status: 'conflict', evidenceIds, reason: 'conflicting-role-evidence' }
  }
  return { role: roles[0], status: 'supported', evidenceIds, reason: null }
}

function resolveArtifact(artifactInclusion) {
  if (artifactInclusion?.identity && Array.isArray(artifactInclusion.evidenceIds)
    && artifactInclusion.evidenceIds.length > 0) {
    return {
      status: 'supported', identity: artifactInclusion.identity,
      relation: artifactInclusion.relation ?? 'artifact-inclusion',
      evidenceIds: artifactInclusion.evidenceIds, reason: null,
    }
  }
  return { status: 'unknown', identity: null, relation: null, evidenceIds: [], reason: 'artifact-not-captured' }
}

export function buildCodeEvidence({
  pr, diff, relations = [], containment = null, artifactInclusion = null,
  deployment = null, activation = null, predecessor = null, identityMapping = null,
} = {}) {
  const identity = canonicalPrIdentity(pr)
  const files = (Array.isArray(diff?.files) ? diff.files : []).filter((file) => !isAggregatePlaceholder(file))
  return Object.freeze({
    pr: identity,
    files,
    revisions: diff?.revisions ?? null,
    measurementKind: diff?.measurementKind ?? (files.length > 0 ? 'captured-file-sum' : 'captured-pr-sum'),
    fileInventoryStatus: diff?.fileInventoryStatus ?? null,
    role: resolveRole({ relations, pr: identity, diff }),
    artifact: resolveArtifact(artifactInclusion),
    predecessor: predecessor ?? { status: 'unknown', reason: 'predecessor-not-captured' },
    deployment: deployment ?? { status: 'unknown', reason: 'artifact-inclusion-is-not-deployment', evidenceIds: [] },
    activation: activation ?? { status: 'unknown', reason: 'artifact-inclusion-is-not-activation', evidenceIds: [] },
    affectedArtifact: containment?.affectedArtifact ?? {
      status: 'unknown', reason: 'fixing-artifact-is-not-affected-artifact',
    },
    identityMapping: identityMapping ?? { status: 'unknown', reason: 'not-attempted' },
  })
}

function foldInventoryRow(state, item, { maxUniquePrs, caseKeysByFeature }) {
  const key = prKey(item.canonical)
  const existing = state.included.get(key)
  const cases = caseKeysByFeature[item.featureKey] ?? []
  if (existing) {
    return {
      included: new Map([...state.included, [key, {
        ...existing,
        dependentFeatureKeys: unique([...existing.dependentFeatureKeys, item.featureKey]),
        dependentCaseKeys: unique([...existing.dependentCaseKeys, ...cases]),
      }]]),
      exclusions: [...state.exclusions, {
        disposition: 'duplicate', reason: 'shared-canonical-pr', pr: item.canonical, featureKey: item.featureKey,
      }],
    }
  }
  if (state.included.size >= maxUniquePrs) {
    return {
      ...state,
      exclusions: [...state.exclusions, {
        disposition: 'excluded', reason: 'unique-pr-ceiling', pr: item.canonical, featureKey: item.featureKey,
      }],
    }
  }
  return {
    included: new Map([...state.included, [key, {
      pr: item.canonical, dependentFeatureKeys: [item.featureKey], dependentCaseKeys: [...cases],
      disposition: 'included', reason: null,
    }]]),
    exclusions: state.exclusions,
  }
}

export function enumerateCasePrInventory({
  sourceManifest, maxUniquePrs = 12, sidecarDigest = null, release = null,
  features = [], caseKeysByFeature = {}, unmappedReleases = [], capturedManifest = null,
} = {}) {
  const declared = (Array.isArray(features) ? features : []).flatMap((feature) => (
    (Array.isArray(feature.prs) ? feature.prs : []).map((pr) => ({
      featureKey: feature.key,
      canonical: canonicalPrIdentity({
        host: sourceManifest?.host, owner: pr.owner, repo: pr.repo, number: pr.number,
      }),
    }))
  ))
  const folded = declared.reduce(
    (state, item) => foldInventoryRow(state, item, { maxUniquePrs, caseKeysByFeature }),
    { included: new Map(), exclusions: [] },
  )
  const deferred = (Array.isArray(unmappedReleases) ? unmappedReleases : []).map((row) => ({
    disposition: 'deferred', reason: row.reason ?? 'release-not-in-approved-manifest', release: row.release,
  }))
  return Object.freeze({
    rows: [...folded.included.values()],
    exclusions: [...folded.exclusions, ...deferred],
    sidecarDigest, release,
    artifactCensus: capturedManifest
      ? { status: 'captured', reason: null }
      : { status: 'unknown', reason: 'manifest-not-attempted' },
  })
}
