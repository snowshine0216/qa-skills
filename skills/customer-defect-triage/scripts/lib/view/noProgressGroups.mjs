import { UNASSIGNED } from '../snapshot/schema.mjs'

export const UNLABELLED = 'unlabelled'
const assigneeGroup = (row) => ({ groupId: row.responsibleQe?.accountId ?? UNASSIGNED,
  responsibleQe: row.responsibleQe?.accountId ?? UNASSIGNED,
  displayName: row.responsibleQe?.displayName ?? 'QE not assigned' })
const processorGroups = (row) => row.labelProcessors.length
  ? row.labelProcessors.map((person) => ({ groupId: person.accountId,
    processorQe: person.accountId, displayName: person.displayName }))
  : [{ groupId: UNLABELLED, processorQe: UNLABELLED, displayName: 'No QE processor label' }]
const memberships = (row, groupBy) => groupBy === 'processor' ? processorGroups(row) : [assigneeGroup(row)]
const isCatchAll = (group) => [UNASSIGNED, UNLABELLED].includes(group.groupId)

export const groupDefinitions = (rows, groupBy) => {
  const groups = rows.flatMap((row) => memberships(row, groupBy))
  return groups.filter((group, index) => groups.findIndex((item) => item.groupId === group.groupId) === index)
    .toSorted((a, b) => Number(isCatchAll(a)) - Number(isCatchAll(b))
      || a.displayName.localeCompare(b.displayName))
}

export const rowsForGroup = (rows, groupBy, groupId) => rows.filter((row) =>
  memberships(row, groupBy).some((group) => group.groupId === groupId))

export const selectedGroupId = (filters, groupBy) =>
  groupBy === 'processor' ? filters.processorQe : filters.responsibleQe
