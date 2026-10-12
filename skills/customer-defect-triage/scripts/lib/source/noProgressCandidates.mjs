import { resolveJiraAccountZone } from '../jiraSource/accountZone.mjs'
import { declareAsOf } from '../jiraSource/asOf.mjs'
import { hydrateKeys } from '../jiraSource/hydrate.mjs'
import {
  buildChangedScopeJql,
  buildOpenScopeJql,
  buildStaleScopeJql,
  distinctKeys,
  jqlFieldName,
  projectClause,
  quoteJql,
  resolveRequiredFields,
  searchRequest,
  sourceReads,
} from '../jira-source.mjs'

const emptySearch = { issues: [], pageCount: 0 }

export function buildNoProgressCandidateJql(config) {
  return [
    `issuetype = ${quoteJql(config.issueType)}`,
    'statusCategory != Done',
    `${quoteJql(jqlFieldName(config.requiredFields.affectedCustomers))} IS NOT EMPTY`,
    projectClause(config),
    'ORDER BY updated ASC, key ASC',
  ].join(' AND ').replace(' AND ORDER BY', ' ORDER BY')
}

function membershipOf({ key, legacyFetched, staleKeys, candidateKeys }) {
  return {
    legacyFetched: legacyFetched.has(key),
    legacyStale: staleKeys.has(key),
    noProgressCandidate: candidateKeys.has(key),
  }
}

function sourceMembershipOfKeys({ keys, legacyFetched, staleKeys, candidateKeys }) {
  return Object.fromEntries(keys.map((key) => [key, membershipOf({
    key, legacyFetched, staleKeys, candidateKeys,
  })]))
}

function attachMembership(issues, sourceMembership) {
  return issues.map((bundle) => ({
    ...bundle,
    sourceMembership: sourceMembership[bundle.issue?.key],
  }))
}

async function searchScope(jiraConfig, jql, deps) {
  return deps.searchJqlPages(jiraConfig, searchRequest(jql))
}

function queryEvidenceOf({
  open, changed, extra, stale, candidate, keys, asOf, extraJql, legacyFetched,
}) {
  const evidence = {
    openPages: open.pageCount,
    changedPages: changed.pageCount,
    stalePages: stale.pageCount,
    candidatePages: candidate.pageCount,
    distinctKeys: keys.length,
    hydrateCount: keys.length,
    hydrateCalls: keys.length,
    asOf,
    openKeyCount: distinctKeys(open.issues).length,
    changedKeyCount: distinctKeys(changed.issues).length,
    staleKeyCount: distinctKeys(stale.issues).length,
    candidateKeyCount: distinctKeys(candidate.issues).length,
    legacyFetchedKeyCount: legacyFetched.length,
  }
  if (!extraJql) return evidence
  return {
    ...evidence,
    extraPages: extra.pageCount,
    extraKeyCount: distinctKeys(extra.issues).length,
  }
}

export async function fetchLiveCandidateUnion(jiraConfig, sourceConfig, options, overrides = {}) {
  const asOf = declareAsOf({ asOf: options.asOf, now: overrides.now })
  const zoned = await resolveJiraAccountZone({ jiraConfig, request: overrides.request })
  const deps = sourceReads(overrides)
  const jiraFields = await deps.getJiraFields(jiraConfig)
  const fieldIds = resolveRequiredFields(jiraFields, sourceConfig.requiredFields)
  const open = await searchScope(jiraConfig, buildOpenScopeJql(sourceConfig), deps)
  const changed = await searchScope(
    jiraConfig, buildChangedScopeJql(sourceConfig, options.since, zoned.timeZone), deps,
  )
  const extra = options.extraJql
    ? await searchScope(jiraConfig, options.extraJql, deps)
    : emptySearch
  const stale = await searchScope(
    jiraConfig, buildStaleScopeJql(sourceConfig, { days: options.days ?? 14 }), deps,
  )
  const candidate = await searchScope(jiraConfig, buildNoProgressCandidateJql(sourceConfig), deps)
  const legacyFetched = distinctKeys(
    open.issues, changed.issues, extra.issues,
    options.trackedOpenKeys ?? [], options.additionalKeys ?? [],
  )
  const staleKeys = distinctKeys(stale.issues)
  const candidateKeys = distinctKeys(candidate.issues)
  const keys = distinctKeys(legacyFetched, staleKeys, candidateKeys)
  const sourceMembership = sourceMembershipOfKeys({
    keys,
    legacyFetched: new Set(legacyFetched),
    staleKeys: new Set(staleKeys),
    candidateKeys: new Set(candidateKeys),
  })
  const issues = attachMembership(
    await hydrateKeys(jiraConfig, keys, deps, { asOf }),
    sourceMembership,
  )
  return {
    fieldIds,
    issues,
    queryEvidence: queryEvidenceOf({
      open, changed, extra, stale, candidate, keys, asOf,
      extraJql: options.extraJql, legacyFetched,
    }),
    sourceMembership,
  }
}
