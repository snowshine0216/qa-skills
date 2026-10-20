import { classificationRecordId } from '../attribution/plan.mjs'
import { readIndexed } from '../ledger/index.mjs'
import { IN_SCOPE_FROM, REPOSITORY, SUGGESTION_INDEX } from '../pr/suggest.mjs'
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

// `status --views pr-tags` (T13-01): each in-scope merged PR with its suggested tags, its confirmation state
// (none until T13-02) and its detail-read state. Open PRs are only counted; closed-unmerged ones only listed.
const OPEN_STATES = ['open', 'draft']
const blank = value => (value === null || value === undefined ? '–' : value)

function tagOf(record) {
  const { schema: _schema, type: _type, repository: _repository, ...facts } = record.snapshot
  return { ...facts, confirmation: { state: 'none' }, revisions: record.history.length }
}

function lineOf(tag) {
  if (tag.detail.state !== 'ok') return `#${tag.number} · unread (detail unavailable, HTTP ${blank(tag.detail.httpStatus)}) · confirmation: none`
  const { kind, kindBasis, humanAssisted, tcsFixedCount, tcsNotFixedCount, loc } = tag.suggested
  const invalid = tag.resultsBlock.state === 'invalid' ? ` · results block invalid (${tag.resultsBlock.reason})` : ''
  return `#${tag.number} ${blank(tag.headRef)} · ${kind} (${kindBasis}) · assisted: ${humanAssisted ? 'yes' : 'no'} · ` +
    `fixed ${blank(tcsFixedCount)} / not fixed ${blank(tcsNotFixedCount)} · LOC ${blank(loc)} (+${blank(tag.additions)}/−${blank(tag.deletions)})` +
    `${invalid} · confirmation: none`
}

export async function prTagsView(store, inventories = []) {
  const pullRequests = (await readIndexed(store, SUGGESTION_INDEX)).map(tagOf).sort((left, right) => right.number - left.number)
  const members = inventories.find(item => item.sourceId === 'automation-prs')?.members ?? null
  const open = members === null ? null : members.filter(member => OPEN_STATES.includes(member.state)).length
  const closedUnmerged = members === null ? null : members.filter(member => member.state === 'closed-unmerged').map(member => member.number)
  return { repository: REPOSITORY, inScopeFrom: IN_SCOPE_FROM, pullRequests, open, closedUnmerged,
    unread: pullRequests.filter(tag => tag.detail.state !== 'ok').length,
    lines: [...pullRequests.map(lineOf), ...(open === null ? [] : [`open: ${open}, asked after merge`])] }
}
