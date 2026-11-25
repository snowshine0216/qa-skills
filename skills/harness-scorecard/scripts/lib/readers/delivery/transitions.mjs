// A feature's status history (SPEC-feature-delivery §4). Pure. Changelog values (the paged
// /issue/<KEY>/changelog `values`) → status moves oldest first, and the first entry to each stage.
// Status names are compared case-insensitively; "Done-or-Validated" is the first entry to either.
import { normalizeHistories } from '../jira/changelog.mjs'

const STAGES = Object.freeze({
  firstInProgress: ['in progress'],
  firstReadyForValidation: ['ready for validation'],
  firstValidationInProgress: ['validation in progress'],
  firstDoneOrValidated: ['done', 'validated'],
})

const iso = (instant) => new Date(instant).toISOString()
const lower = (name) => (typeof name === 'string' ? name.trim().toLowerCase() : '')

// [{ from, to, at }] for field `status`, oldest first; null when the history is malformed.
export const statusTransitions = (values) => {
  const histories = normalizeHistories(values)
  if (!histories) return null
  return histories.flatMap((h) => h.items
    .filter((item) => item.field === 'status')
    .map((item) => ({ from: item.fromString ?? null, to: item.toString ?? null, at: iso(h.created) })))
}

const firstInto = (transitions, names) => transitions.find((t) => names.includes(lower(t.to)))?.at ?? null

// transitions null (unreadable changelog) → every entry null.
export const firstEntries = (transitions) =>
  Object.fromEntries(Object.entries(STAGES).map(([field, names]) => [field, transitions ? firstInto(transitions, names) : null]))
