{
// In-memory only: survives panel re-renders, never browser storage.
// Drafts, retry bodies, revisions and notices are all keyed by metric and effective date.
const drafts = new Map(), pending = new Map(), revisions = new Map(), notices = new Map()
let selection = null

const keyOf = (metricId, effectiveDate) => `${metricId}|${effectiveDate}`

globalThis.qaTargetsState = {
  keyOf,
  selection: () => selection,
  select(next) { selection = { metricId: next.metricId, effectiveDate: next.effectiveDate } },
  draft: key => drafts.get(key) ?? null,
  saveDraft(key, patch) { drafts.set(key, { ...drafts.get(key), ...patch }) },
  pending: key => pending.get(key) ?? null,
  setPending(key, value) { pending.set(key, value) },
  clearPending(key) { pending.delete(key) },
  revision: key => revisions.get(key),
  setRevision(key, revision) { revisions.set(key, revision) },
  notice: key => notices.get(key) ?? null,
  setNotice(key, next) { notices.set(key, next) },
  // An acknowledged save is the only event that drops the draft and its retry body together.
  acknowledge(key, revision) {
    drafts.delete(key)
    pending.delete(key)
    revisions.set(key, revision)
  },
}
}
