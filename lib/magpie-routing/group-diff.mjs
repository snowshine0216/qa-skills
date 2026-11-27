// Pure comparison between the repository's group definitions and the pilot's
// live groups, plus the ordered magpie commands that reconcile them.
// Only groups whose id starts with `qa-` are ever reported or changed.

import { syncOrder } from './groups.mjs'

const QA_PREFIX = 'qa-'
const ROW = /^\s+(\S+)\s+group\/(\S+)\s+(\S+) · stays (\S+)\s+(.+?)\s*$/

const isNested = (member) => member.ref.startsWith('group/')
const memberArg = (member) => (isNested(member) ? member.ref : `${member.ref}:${member.effort}`)

function parseRow(line) {
  const match = ROW.exec(line)
  if (!match || match[1] !== match[2]) return []
  const [, id, , routing, stays, members] = match
  return [{ id, routing, stays, members: members.split(' → ') }]
}

export function parseGroupsListing(text) {
  return text.split('\n').flatMap(parseRow)
}

function keptMembers(group, keptIds) {
  return group.members
    .filter((member) => (isNested(member) ? keptIds.has(member.ref.slice('group/'.length)) : member.status === 'verified'))
    .map(memberArg)
}

export function expectedGroups(defined) {
  return syncOrder(defined).reduce((kept, group) => {
    const keptIds = new Set(kept.map(({ id }) => id))
    const members = keptMembers(group, keptIds)
    if (members.length === 0) return kept
    return [...kept, { id: group.id, routing: group.routing, stays: group.stays, members }]
  }, [])
}

const describeMembers = ({ members }) => members.join(' → ')
const describeFull = (group) => `${describeMembers(group)} (${group.routing}, ${group.stays})`
const sameMembers = (a, b) => describeMembers(a) === describeMembers(b)
const sameShape = (a, b) => describeFull(a) === describeFull(b)

function compare(want, have) {
  if (!have) return { id: want.id, problem: 'missing', expected: describeMembers(want), live: null }
  if (sameShape(want, have)) return null
  const describe = sameMembers(want, have) ? describeFull : describeMembers
  return { id: want.id, problem: 'changed', expected: describe(want), live: describe(have) }
}

const staleGroups = (expected, live) => {
  const wanted = new Set(expected.map(({ id }) => id))
  return live.filter(({ id }) => id.startsWith(QA_PREFIX) && !wanted.has(id))
}

export function diffGroups(expected, live) {
  const liveById = new Map(live.map((group) => [group.id, group]))
  const drift = expected.map((want) => compare(want, liveById.get(want.id))).filter(Boolean)
  const stale = staleGroups(expected, live).map((group) => ({
    id: group.id,
    problem: 'stale',
    expected: null,
    live: describeMembers(group),
  }))
  return [...drift, ...stale]
}

export function planSync(defined, live) {
  const expected = expectedGroups(defined)
  const adds = expected.map(({ id, routing, stays, members }) => [
    'group',
    'add',
    id,
    `models=${members.join(',')}`,
    `routing=${routing}`,
    `stays=${stays}`,
  ])
  const removes = staleGroups(expected, live).map(({ id }) => ['group', 'rm', id])
  return [...adds, ...removes]
}
