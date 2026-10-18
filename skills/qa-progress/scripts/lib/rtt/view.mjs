import { importFcWorks } from './fc-import.mjs'
import { readIndexed } from '../ledger/index.mjs'

// Compact RTT census + linked FC works + retained label receipts (AC20-AC25).
function selectionOf(members) {
  const first = members[0]?.selection
  return { basis: first?.basis ?? 'daily-rtt-eligible', inferredFrom: [],
    notInferredFrom: first?.notInferredFrom ?? ['customer-rca', 'feature-obligations', 'automation-prs'] }
}

function issueRows(members, works) {
  return members.map(member => ({
    issueId: member.issueId, key: member.key, disposition: member.disposition,
    works: works.filter(work => member.workIds.includes(work.workId)).map(work => work.workId) }))
}

export async function rttView(store, { fcStore, inventory }) {
  const members = inventory?.members ?? []
  const unqualified = (inventory?.gaps ?? []).some(gap => gap.code === 'rtt-source-unqualified')
    || inventory?.status !== 'complete'
  const workIds = [...new Set(members.flatMap(member => member.workIds ?? []))]
  const works = fcStore ? await importFcWorks(fcStore, workIds) : []
  const labels = (await readIndexed(store, 'label-receipts')).map(record => record.snapshot)
  return { selection: selectionOf(members),
    denominator: unqualified || inventory == null
      ? { state: 'unavailable', reason: 'rtt-source-unqualified' }
      : { state: 'available', value: members.length },
    members: members.map(({ issueId, key, disposition, workIds }) => ({ issueId, key, disposition, workIds })),
    issues: issueRows(members, works), works, labels }
}
