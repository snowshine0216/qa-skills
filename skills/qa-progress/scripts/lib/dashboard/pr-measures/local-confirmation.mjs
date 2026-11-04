import { factsDigestOf } from '../../pr/suggest.mjs'
import { validAnswer } from './source-reader.mjs'

// M4: an owner answer saved from the dashboard (metrics.sqlite `pr_owner_confirmations`) joins a PR only while it is
// bound to that PR's current confirmable facts. A synced ledger answer that is confirmed for the same facts wins.

// The digest an owner confirms: the same recomputation the ledger authority uses (authority.mjs).
export function currentFactsDigest(entry) {
  const facts = entry?.facts
  if (facts?.detail?.state !== 'ok') return null
  try {
    return factsDigestOf({ title: facts.title, headRef: facts.headRef, loc: facts.suggested?.loc ?? null, resultsBlock: facts.resultsBlock })
  } catch { return null }
}

const keyOf = (repository, number) => `${repository}#${number}`

function localConfirmation(answer, digest) {
  const bound = answer.factsDigest === digest && validAnswer(answer.value)
  return { state: bound ? 'confirmed' : 'stale', source: 'dashboard', gap: null, revision: answer.revision,
    recordedAt: answer.committedAt, answer: { confirmed: answer.value, factsDigest: answer.factsDigest, basis: 'dashboard-owner',
      reason: answer.reason, mutationId: answer.mutationId } }
}

export function withLocalConfirmation(entry, answers) {
  if (entry.confirmation?.state === 'confirmed') return entry
  const answer = answers.get(keyOf(entry.repository, entry.number))
  if (!answer) return entry
  return { ...entry, confirmation: localConfirmation(answer, currentFactsDigest(entry)), ledgerConfirmation: entry.confirmation ?? null }
}

export function localConfirmationIndex(answers = []) {
  return new Map(answers.map(answer => [keyOf(answer.repository, answer.number), answer]))
}
