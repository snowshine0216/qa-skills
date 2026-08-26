export const CI_LABEL = 'web_dossier_ci'
export const CI_TRIGGER_FILENAME = 'ci_trigger.json'
export const DEFAULT_POLL_MS = 2000

/** Pure: empty, absent, or whitespace-only tcList is the halt-checklist / identity empty. */
export function isEmptyTcList(value) {
  return value == null || String(value).trim() === ''
}
