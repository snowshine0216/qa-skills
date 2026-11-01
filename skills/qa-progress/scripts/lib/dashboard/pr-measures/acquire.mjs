import { suggestionFacts, REPOSITORY } from '../../pr/suggest.mjs'
import { readPullRequestSearch } from '../../sources/github-search.mjs'
import { reviewInstant } from '../source.mjs'
import { retainedPrs } from './last-good.mjs'
import { readonlyReader, readExisting, joinedConfirmation, retainAcknowledgedConfirmation } from './source-reader.mjs'
function sanitizedHistory(history) {
  return history.map(({ snapshot, revisionId, recordedAt, actor, digest }) => ({ snapshot, revisionId, recordedAt, actor, digest }))
}
async function acquirePr(item, github, reader, retained) {
  const existing = retainAcknowledgedConfirmation(await readExisting(reader, item.number, github.approvedReviewer), retained, github.approvedReviewer)
  let detail
  try { detail = { state: 'ok', pull: await github.searchPage.pullDetail(item.number) } }
  catch (error) { detail = { state: 'unavailable', httpStatus: Number.isInteger(error.status) ? error.status : null } }
  const read = suggestionFacts(item, detail)
  const lastGood = retained?.facts?.detail?.state === 'ok' ? retained : null
  const facts = detail.state === 'ok' ? read : lastGood?.facts ?? existing.facts ?? read
  const observedAt = detail.state === 'ok' ? (reviewInstant(item.updated_at) ? item.updated_at : null) :
    lastGood ? lastGood.observedAt : existing.facts?.fetchedAt ?? null
  const mergedAt = detail.state === 'ok' ? detail.pull.merged_at ?? null : lastGood ? lastGood.mergedAt : existing.facts?.mergedAt ?? item.pull_request?.merged_at ?? null
  return { repository: REPOSITORY, number: item.number,
    state: detail.state === 'ok' ? detail.pull.state ?? item.state : lastGood?.state ?? item.state,
    draft: detail.state === 'ok' ? detail.pull.draft === true : lastGood?.draft ?? item.draft === true,
    mergedAt, facts, readState: detail.state, httpStatus: detail.httpStatus ?? null,
    observedAt, lastGoodObservedAt: facts?.detail?.state === 'ok' ? observedAt : null,
    confirmation: joinedConfirmation(existing, facts), suggested: facts?.suggested ?? null,
    suggestionHistory: sanitizedHistory(existing.suggestionHistory), confirmationHistory: sanitizedHistory(existing.confirmationHistory) }
}
export async function acquirePrs(github, descriptor, retainedEvidence) {
  const search = await readPullRequestSearch(descriptor.definitions[0], github.searchPage)
  const reader = readonlyReader(github), retained = retainedPrs(retainedEvidence, descriptor)
  const entries = [], rejectedMembers = []
  for (const [index, item] of search.issues.entries()) {
    if (!Number.isSafeInteger(item.number) || item.number < 1 || search.issues.filter(other => other.number === item.number).length !== 1) {
      rejectedMembers.push({ index, code: 'INVALID_OR_DUPLICATE_PR_NUMBER' }); continue
    }
    entries.push(await acquirePr(item, github, reader, retained.find(entry => entry.number === item.number)))
  }
  return { schema: 'qa-progress-github-pr-evidence/v1', acquisition: descriptor, entries,
    search: { status: search.status, terminalReached: search.terminalReached, pages: search.pages,
      omissions: search.omissions, searchCap: search.searchCap, error: search.error ?? null }, rejectedMembers,
    gaps: [...search.omissions, ...(!reader ? [{ code: 'PR_SOURCE_LEDGER_UNAVAILABLE' }] : []),
      ...entries.flatMap(entry => [...(entry.readState !== 'ok' ? [{ code: 'PR_DETAIL_UNAVAILABLE', number: entry.number }] : []),
        ...((entry.confirmation.gap || entry.confirmation.readGap) ? [{ code: entry.confirmation.gap || entry.confirmation.readGap, number: entry.number }] : [])])] }
}
