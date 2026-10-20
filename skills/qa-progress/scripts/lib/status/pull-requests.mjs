import { classificationRecordId } from '../attribution/plan.mjs'
import { confirmableFactsOf, confirmationStateOf, readConfirmation } from '../confirm/records.mjs'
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

// `status --views pr-tags` (T13-01, T13-02): each in-scope merged PR with its suggested tags, its confirmation
// (bound to the facts digest it was made against; `stale` once the facts changed) and its detail-read state. Open PRs are only counted; closed-unmerged ones only listed.
// Refined G3 (amendment R2): while reads fail, the latest good revision stays reachable as `lastGood` and
// the line is a 'stale read'; 'unread' is only a PR that never had a successful read.
const OPEN_STATES = ['open', 'draft']
export const blank = value => (value === null || value === undefined ? '–' : value)
const isOk = snapshot => snapshot.detail.state === 'ok'

// The latest ok revision while the current read is unavailable, else null.
export function lastGoodOf(record) {
  if (isOk(record.snapshot)) return null
  const index = record.history.findLastIndex(entry => isOk(entry.snapshot))
  if (index < 0) return null
  const { title, headRef, additions, deletions, changedFiles, resultsBlock, suggested, factsDigest, fetchedAt } = record.history[index].snapshot
  return { revision: index + 1, revisionId: record.history[index].revisionId, fetchedAt, factsDigest: factsDigest ?? null,
    title, headRef, additions, deletions, changedFiles, resultsBlock, suggested }
}

async function tagOf(store, record) {
  const { schema: _schema, type: _type, repository: _repository, ...facts } = record.snapshot
  const confirmation = confirmationOf(await readConfirmation(store, facts.number), confirmableFactsOf(record))
  return { ...facts, confirmation, revisions: record.history.length, lastGood: lastGoodOf(record) }
}

function confirmationOf(record, facts) {
  const state = confirmationStateOf(record, facts)
  if (state === 'none') return { state }
  const { schema: _schema, type: _type, repository: _repository, number: _number, ...answer } = record.snapshot
  return { state, revision: record.history.length, ...answer,
    history: record.history.map((entry, index) => ({ revision: index + 1, recordedAt: entry.recordedAt, batchId: entry.snapshot.batchId,
      itemNo: entry.snapshot.itemNo, basis: entry.snapshot.basis, confirmed: entry.snapshot.confirmed })) }
}

// One PR's facts as the owner sees them: branch, kind and basis, assisted, TC counts, LOC, results block problems.
// `suggested` is whatever values are being shown (the suggestion, or a batch item's pre-filled values).
// `notes` (confirm-batch re-asks, R8) replace the kind's basis and annotate assisted and the counts.
export function factsLine({ number, headRef, additions, deletions, resultsBlock, suggested }, notes = {}) {
  const { kind, kindBasis, humanAssisted, tcsFixedCount, tcsNotFixedCount, loc } = suggested
  const invalid = resultsBlock.state === 'invalid' ? ` · results block invalid (${resultsBlock.reason})` : ''
  return `#${number} ${blank(headRef)} · ${kind} (${notes.kind ?? kindBasis}) · assisted: ${yesNo(humanAssisted)}${notes.assisted ?? ''} · ` +
    `fixed ${blank(tcsFixedCount)} / not fixed ${blank(tcsNotFixedCount)}${notes.counts ?? ''} · ` +
    `LOC ${blank(loc)} (+${blank(additions)}/−${blank(deletions)})${invalid}`
}

export const yesNo = flag => (flag ? 'yes' : 'no')

function confirmationLine({ state, confirmed, basis, revision }) {
  if (state === 'none') return ' · confirmation: none'
  const { kind, humanAssisted, tcsFixedCount, tcsNotFixedCount, loc } = confirmed
  const line = ` · confirmed: ${kind}, assisted ${yesNo(humanAssisted)}, fixed ${tcsFixedCount} / not fixed ${tcsNotFixedCount}, ` +
    `LOC ${blank(loc)} (${basis}, r${revision})`
  return state === 'stale' ? `${line} · confirmation stale` : line
}

function lineOf(tag) {
  const confirmation = confirmationLine(tag.confirmation)
  if (isOk(tag)) return `${factsLine(tag)}${confirmation}`
  const failure = `detail unavailable, HTTP ${blank(tag.detail.httpStatus)}`
  if (!tag.lastGood) return `#${tag.number} · unread (${failure})${confirmation}`
  return `${factsLine({ number: tag.number, ...tag.lastGood })} · stale read (${failure}; last good read ${tag.lastGood.fetchedAt})${confirmation}`
}

export async function prTagsView(store, inventories = []) {
  let pullRequests = []
  for (const record of await readIndexed(store, SUGGESTION_INDEX)) pullRequests = [...pullRequests, await tagOf(store, record)]
  pullRequests.sort((left, right) => right.number - left.number)
  const members = inventories.find(item => item.sourceId === 'automation-prs')?.members ?? null
  const open = members === null ? null : members.filter(member => OPEN_STATES.includes(member.state)).length
  const closedUnmerged = members === null ? null : members.filter(member => member.state === 'closed-unmerged').map(member => member.number)
  return { repository: REPOSITORY, inScopeFrom: IN_SCOPE_FROM, pullRequests, open, closedUnmerged,
    unread: pullRequests.filter(tag => !isOk(tag) && !tag.lastGood).length,
    stale: pullRequests.filter(tag => !isOk(tag) && tag.lastGood).length,
    lines: [...pullRequests.map(lineOf), ...(open === null ? [] : [`open: ${open}, asked after merge`])] }
}
