import { SAFETY_FLAGS } from '../../../../../lib/ai-qa/safetyFlags.mjs'

// `authorization.assertion_changes` in fix_plan.json: the machine form of the approved assertion table.
// Optional. Each entry names the selected TC, the declared path, the before/after and reason the human
// approved, and the safety-scan flags this change is expected to raise (the ai-qa/v1 block marks a scan
// flag approved only when an approved entry on the same path names it). The authorization digest covers
// it, so editing an entry after approval voids the approval.
export const ASSERTION_CHANGES_KEY = 'assertion_changes'
const ENTRY_KEYS = ['after', 'before', 'flags', 'path', 'reason', 'tc']

const exactKeys = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).sort().join('|') === keys.join('|')
const text = value => typeof value === 'string' && value.trim() !== ''
const listed = value => (Array.isArray(value) ? value : [])

function entryErrors(change, index, { declaredPaths, caseIds }) {
  const at = `assertion_changes[${index}]`
  if (!exactKeys(change, ENTRY_KEYS)) return [`${at} has invalid fields (expected ${ENTRY_KEYS.join(', ')})`]
  return [
    ...(declaredPaths.has(change.path) ? [] : [`${at}.path ${change.path} needs an exact declared_changes operation`]),
    ...(caseIds.has(change.tc) ? [] : [`${at}.tc ${change.tc} is not in selected_cases`]),
    ...(Array.isArray(change.flags) && change.flags.every(flag => SAFETY_FLAGS.includes(flag))
      ? [] : [`${at}.flags must list safety-scan flags (${SAFETY_FLAGS.join(', ')})`]),
    ...([change.before, change.after, change.reason].every(text) ? [] : [`${at} needs before, after and reason`]),
  ]
}

export function assertionChangeErrors(authorization) {
  const changes = authorization?.[ASSERTION_CHANGES_KEY]
  if (changes === undefined) return []
  if (!Array.isArray(changes)) return ['authorization.assertion_changes must be an array']
  const scope = {
    declaredPaths: new Set(listed(authorization.declared_changes).map(change => change?.path)),
    caseIds: new Set(listed(authorization.selected_cases).map(testCase => testCase?.id)),
  }
  return changes.flatMap((change, index) => entryErrors(change, index, scope))
}
