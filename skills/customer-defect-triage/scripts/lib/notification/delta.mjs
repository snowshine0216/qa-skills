import { canonicalJson } from '../canonical-json.mjs'

const KINDS = Object.freeze([
  'membership', 'category', 'progress', 'proposal', 'reconciliation', 'warning',
])

const rowsOf = (snapshot) => {
  if (snapshot == null) return []
  if (Array.isArray(snapshot)) return snapshot
  if (Array.isArray(snapshot.rows)) return snapshot.rows
  return snapshot.issueKey ? [snapshot] : []
}

const byKey = (rows) => Object.fromEntries(rows.map((row) => [row.issueKey, row]))

const processedByOf = (row) => Object.freeze(
  Array.isArray(row?.processedBy) ? [...row.processedBy] : [],
)

const processedKey = (value) => value?.accountId ?? value

const inTriage = (row) => row != null && row.inTriage !== false

const categoryOf = (row) => {
  if (!row) return null
  if (row.category) return row.category
  if (row.escalated === true) return 'Escalated'
  if (row.unscheduled === true && row.disposition === 'accepted') return 'Unscheduled · AI proposed'
  if (row.unscheduled === true) return 'Unscheduled · Needs human review'
  return null
}

const presentationOf = (row) => row?.recentAssignment?.presentation ?? row?.reconciliation ?? null

const proposalOf = (row) => ({
  disposition: row?.disposition ?? null,
  proposedQePOC: row?.proposedQePOC ?? null,
})

const progressOf = (row) => ({
  lastMeaningfulProgressAt: row?.lastMeaningfulProgressAt ?? null,
  status: row?.status ?? null,
  priority: row?.priority ?? null,
  assignee: row?.assignee ?? row?.currentAssignee ?? null,
  processedBy: processedByOf(row).map(processedKey),
})

const emit = (kind, prev, next, issueKey = next?.issueKey ?? prev?.issueKey ?? null) =>
  Object.freeze({
    kind,
    issueKey,
    material: true,
    actionId: `${kind}:${issueKey ?? 'projection'}`,
    processedBy: processedByOf(next ?? prev),
    from: prev ?? null,
    to: next ?? null,
  })

const changed = (left, right) => canonicalJson(left) !== canonicalJson(right)

const compareExisting = (prev, next) => KINDS.filter((kind) => {
  if (kind === 'membership') return inTriage(prev) !== inTriage(next)
  if (kind === 'category') return categoryOf(prev) !== categoryOf(next)
  if (kind === 'progress') return changed(progressOf(prev), progressOf(next))
  if (kind === 'proposal') return changed(proposalOf(prev), proposalOf(next))
  if (kind === 'reconciliation') return presentationOf(prev) !== presentationOf(next)
  return Boolean(prev?.noProgress14Days) !== Boolean(next?.noProgress14Days)
}).map((kind) => emit(kind, prev, next))

const compareRow = (prev, next) => {
  if (!next) return inTriage(prev) ? [emit('membership', prev, next)] : []
  if (!prev) return inTriage(next) ? [emit('membership', prev, next)] : []
  return compareExisting(prev, next)
}

const compareHealth = (previous, next) => (
  changed(previous?.health ?? null, next?.health ?? null)
    ? [emit('health', previous?.health ?? null, next?.health ?? null, null)]
    : []
)

export const deriveMaterialDeltas = ({ previous = null, next = null } = {}) => {
  const prevRows = rowsOf(previous)
  const nextRows = rowsOf(next)
  const prevByKey = byKey(prevRows)
  const nextByKey = byKey(nextRows)
  const keys = [...new Set([...prevRows, ...nextRows].map((row) => row.issueKey))]
  return Object.freeze([
    ...keys.flatMap((key) => compareRow(prevByKey[key] ?? null, nextByKey[key] ?? null)),
    ...compareHealth(previous, next),
  ])
}
