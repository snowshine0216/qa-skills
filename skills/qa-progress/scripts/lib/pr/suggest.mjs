import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { appendAccepted, verifiedReadback } from '../ledger/append.mjs'
import { addToIndex } from '../ledger/index.mjs'
import { guessKind } from './kind.mjs'
import { parseResultsBlock } from './results-block.mjs'

// PR suggestions (T13 spec (a)/(b), amendment R1). Each in-scope merged PR gets one read-only detail read
// while it has no suggestion, its updated_at changed, or its last read was unavailable. A suggestion is a
// suggestion only: it never counts until the owner confirms it (T13-02). The PR body is never stored.
export const REPOSITORY = 'mstr-kiai/web-dossier'
export const SUGGESTION_INDEX = 'pr-suggestions'
export const IN_SCOPE_FROM = '2026-10-01T00:00:00+08:00'

export const suggestionRecordId = number => `qp-prsugg-${digestValue(`${REPOSITORY}#${number}`).slice(0, 40)}`

const mergedAtOf = item => item.pull_request?.merged_at ?? null
export const isInScope = item => mergedAtOf(item) !== null && Date.parse(mergedAtOf(item)) >= Date.parse(IN_SCOPE_FROM)

const searchFacts = item => ({ schema: 'qa-progress/v1', type: 'pr-suggestion', repository: REPOSITORY, number: item.number,
  title: item.title ?? null, state: 'merged', mergedAt: mergedAtOf(item), updatedAt: item.updated_at ?? null })

const isCount = value => Number.isInteger(value) && value >= 0

function suggestedTags({ title, headRef, additions, deletions, block }) {
  const valid = block.state === 'valid'
  const { kind, basis } = guessKind({ blockKind: valid ? block.kind : null, title, headRef })
  return { kind, kindBasis: basis, humanAssisted: false, tcsFixed: valid ? block.tcsFixed : null,
    tcsNotFixed: valid ? block.tcsNotFixed : null, tcsFixedCount: valid ? block.tcsFixed.length : null,
    tcsNotFixedCount: valid ? block.tcsNotFixed.length : null,
    loc: isCount(additions) && isCount(deletions) ? additions + deletions : null }
}

// What an owner confirms (amendment R2): title, branch, LOC and results block. updatedAt and fetchedAt are
// not in it, so the digest is stable across re-reads of unchanged facts. T13-02 binds confirmations to it.
// Amendment R4: TC order and duplicates, and title whitespace, are not changes an owner would confirm, so
// the digest is taken over sorted, de-duplicated TC lists and a trimmed, single-spaced title.
const sortedUnique = ids => [...new Set(ids)].sort()
const byId = entries => sortedUnique(entries.map(entry => entry.id)).map(id => entries.find(entry => entry.id === id))
const normalTitle = title => (typeof title === 'string' ? title.trim().replace(/\s+/g, ' ') : title)
const normalBlock = block => (block.state === 'valid'
  ? { ...block, tcsFixed: sortedUnique(block.tcsFixed), tcsNotFixed: byId(block.tcsNotFixed) } : block)

export const factsDigestOf = ({ title, headRef, loc, resultsBlock }) =>
  digestValue({ title: normalTitle(title), headRef, loc, resultsBlock: normalBlock(resultsBlock) })

// The facts of one read. An unavailable read keeps the search facts only; nothing is guessed (R1 G3).
export function suggestionFacts(item, read) {
  const base = searchFacts(item)
  if (read.state === 'unavailable') {
    return { ...base, headRef: null, additions: null, deletions: null, changedFiles: null,
      detail: { state: 'unavailable', httpStatus: read.httpStatus }, bodyDigest: null, resultsBlock: null, suggested: null }
  }
  const { pull } = read
  const facts = { ...base, mergedAt: pull.merged_at ?? base.mergedAt, headRef: pull.head?.ref ?? null,
    additions: pull.additions ?? null, deletions: pull.deletions ?? null, changedFiles: pull.changed_files ?? null }
  const block = parseResultsBlock(pull.body)
  const suggested = suggestedTags({ ...facts, block })
  return { ...facts, detail: { state: 'ok' }, bodyDigest: digestValue(pull.body ?? ''), resultsBlock: block, suggested,
    factsDigest: factsDigestOf({ title: facts.title, headRef: facts.headRef, loc: suggested.loc, resultsBlock: block }) }
}

const withoutFetchedAt = ({ fetchedAt: _fetchedAt, ...facts }) => facts

const needsRead = (latest, item) => latest === null || latest.detail.state === 'unavailable' ||
  latest.updatedAt !== (item.updated_at ?? null)

async function readDetail(readPull, number) {
  if (!readPull) return { state: 'unavailable', httpStatus: null }
  try {
    return { state: 'ok', pull: await readPull(number) }
  } catch (error) {
    return { state: 'unavailable', httpStatus: Number.isInteger(error?.status) ? error.status : null }
  }
}

// A revision is appended only when the facts change, and is read back like every other writer's record.
// The revision number is part of the source key, so facts that return to an earlier value append a new
// revision instead of replaying the old one.
async function saveSuggestion(store, record, facts, envelope, now) {
  const latest = record?.snapshot ?? null
  if (latest && digestValue(withoutFetchedAt(latest)) === digestValue(facts)) return
  const revision = (record?.history.length ?? 0) + 1
  const receipt = await appendAccepted(store, { id: suggestionRecordId(facts.number), kind: 'qa-progress-pr-suggestion',
    sourceKey: `pr-suggestion:${REPOSITORY}#${facts.number}:r${revision}:${digestValue(facts)}`,
    payload: { ...facts, fetchedAt: now } }, envelope)
  await verifiedReadback(store, receipt)
}

// The summary is the detail state of every in-scope PR after this run, not the reads it made, so an
// exact replay (which reads nothing new) gives identical receipt bytes. An unavailable PR is always
// re-read, so every PR not read this run is `ok`.
// Every in-scope PR has a record once the loop ends, and all of them are re-added to the index each run
// (as record.mjs and report.mjs do on replay): a run interrupted between an append and the index write
// is repaired by the next run, and an unchanged index is not rewritten, so exact replays stay byte-identical.
export async function suggestPullRequests({ items, store, envelope, readPull, now }) {
  const inScope = items.filter(isInScope)
  let unavailable = []
  for (const item of inScope) {
    const record = await store.read(suggestionRecordId(item.number))
    if (!needsRead(record?.snapshot ?? null, item)) continue
    const facts = suggestionFacts(item, await readDetail(readPull, item.number))
    if (facts.detail.state === 'unavailable') unavailable = [...unavailable, { number: item.number, httpStatus: facts.detail.httpStatus }]
    await saveSuggestion(store, record, facts, envelope, now)
  }
  await addToIndex(store, SUGGESTION_INDEX, inScope.map(item => suggestionRecordId(item.number)), envelope)
  return { details: { inScope: inScope.length, ok: inScope.length - unavailable.length, unavailable },
    gaps: unavailable.map(({ number, httpStatus }) => ({ code: 'detail-unavailable', number, httpStatus })) }
}

// Shared boundary for sanitized daily snapshots; uses the same identities and immutable writer.
export async function saveSuggestionFacts({ store, facts, envelope, now }) {
  await saveSuggestion(store, await store.read(suggestionRecordId(facts.number)), facts, envelope, now)
  await addToIndex(store, SUGGESTION_INDEX, [suggestionRecordId(facts.number)], envelope)
}
