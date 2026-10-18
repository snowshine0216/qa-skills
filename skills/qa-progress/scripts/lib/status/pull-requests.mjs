import { classificationRecordId } from '../attribution/plan.mjs'
import { readIndexed } from '../ledger/index.mjs'

const REPOSITORY = 'mstr-kiai/web-dossier'
const UNCLASSIFIED = { value: 'unknown', basis: 'not-classified', evidenceRef: null, history: 0 }

async function classificationOf(store, number) {
  const record = await store.read(classificationRecordId(REPOSITORY, number))
  if (!record) return UNCLASSIFIED
  const { classification, basis, evidenceRef } = record.snapshot
  return { value: classification, basis, evidenceRef, history: record.history.length }
}

// Joins sourced classifications and links onto the PR population (read-only).
export async function withPullRequestFacts(store, inventory) {
  if (inventory.sourceId !== 'automation-prs') return inventory
  const links = (await readIndexed(store, 'pr-links')).map(record => record.snapshot)
  let members = []
  for (const member of inventory.members) {
    members = [...members, { ...member, classification: await classificationOf(store, member.number),
      links: links.filter(link => link.number === member.number).map(({ relation, target }) => ({ relation, target })) }]
  }
  return { ...inventory, members }
}
