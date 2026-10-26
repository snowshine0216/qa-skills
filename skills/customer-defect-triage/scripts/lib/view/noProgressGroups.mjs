export const UNLABELLED = 'unlabelled'
export const UNKNOWN = 'unknown'
const catchAll = (id) => ({ groupId: id, processorQe: id,
  displayName: id === UNKNOWN ? 'Processor labels unknown' : 'No recognized QE label' })
const memberships = (row) => {
  if (!Array.isArray(row.labelProcessors)) return [catchAll(UNKNOWN)]
  return row.labelProcessors.length ? row.labelProcessors.map((person) => ({
    groupId: person.accountId, processorQe: person.accountId, displayName: person.displayName,
  })) : [catchAll(UNLABELLED)]
}
const rank = (group) => {
  if (group.groupId === UNLABELLED) return 4
  if (group.groupId === UNKNOWN) return 3
  return ({ yatong: 0, yaolli: 1 })[group.displayName] ?? 2
}
export const groupDefinitions = (rows) => rows.flatMap(memberships)
  .filter((group, index, groups) => groups.findIndex((item) => item.groupId === group.groupId) === index)
  .toSorted((a, b) => rank(a) - rank(b) || a.displayName.localeCompare(b.displayName))

export const rowsForGroup = (rows, _groupBy, groupId) => rows.filter((row) =>
  memberships(row).some((group) => group.groupId === groupId))

// Compatibility owner summaries are consumed by the unchanged reminder card.
export const legacyOwnerGroups = (rows) => {
  const identity = (row) => row.responsibleQe?.accountId ?? 'unassigned'
  const ids = [...new Set(rows.map(identity))]
  return ids.map((id) => {
    const members = rows.filter((row) => identity(row) === id)
    return { groupId: id, responsibleQe: id,
      displayName: members[0].responsibleQe?.displayName ?? 'QE not assigned',
      count: members.length, oldestInactivityDays: members[0].inactivityDays }
  }).toSorted((a, b) => Number(a.groupId === 'unassigned') - Number(b.groupId === 'unassigned')
    || a.displayName.localeCompare(b.displayName))
}
