import { normalizedInstant } from './time.mjs'

// Feature obligations (AC70): independent of customer projects/markers/PRs.
const OWNER_FIELD_ID = 'customfield_10520'
const asList = value => (Array.isArray(value) ? value : value ? [value] : [])

const releaseIdentity = version => ({ id: version.id ?? null, name: version.name ?? version.value ?? null })

export function projectFeature(issue, definition) {
  const owner = asList(issue.fields?.customfield_10520)[0]
  return { issueId: issue.id, key: issue.key, summary: issue.fields?.summary ?? null, membership: 'member',
    reason: 'matches-feature-query', issueType: issue.fields?.issuetype?.name ?? null,
    selectedRelease: definition.selection.release, returnedReleases: asList(issue.fields?.customfield_10422).map(releaseIdentity),
    owner: { accountId: owner?.accountId ?? null } }
}

export const ownerChanges = history => history.entries.flatMap(entry => (entry.items ?? [])
  .filter(item => item.fieldId === OWNER_FIELD_ID)
  .map(item => ({ at: normalizedInstant(entry.created), fieldId: OWNER_FIELD_ID, from: item.from ?? null, to: item.to ?? null })))
