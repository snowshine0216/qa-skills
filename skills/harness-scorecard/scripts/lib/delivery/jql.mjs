// Population JQL of the Feature delivery tab (SPEC-feature-delivery §2). Pure. A release or owner is
// put into JQL only after it matches its shape; anything else throws before a query exists.
import { isReleaseName } from './releases.mjs'

export const RELEASE_FIELD = '"release[version picker (single version)]"'
const OWNER_RE = /^(?:\d+:)?[0-9a-f][0-9a-f-]{15,}$/i

export const isOwnerId = (value) => typeof value === 'string' && OWNER_RE.test(value)

const releaseOf = (release) => {
  if (!isReleaseName(release)) throw new Error('BAD_RELEASE')
  return release
}

const ownerList = (owners) => {
  if (!Array.isArray(owners) || owners.length === 0) throw new Error('NO_OWNERS')
  if (!owners.every(isOwnerId)) throw new Error('BAD_OWNER')
  return `(${owners.map((o) => `"${o}"`).join(', ')})`
}

const inRelease = (release) => `${RELEASE_FIELD} = "${releaseOf(release)}" ORDER BY key ASC`

export const featureJql = ({ release, owners }) =>
  `issuetype = Feature AND "qa owner" IN ${ownerList(owners)} AND ${inRelease(release)}`

export const erStoryJql = ({ release, owners }) => {
  const list = ownerList(owners)
  return `issuetype = Story AND "Intent" = "Enhancement Request" AND (assignee IN ${list} OR "qa owner" IN ${list}) AND ${inRelease(release)}`
}
