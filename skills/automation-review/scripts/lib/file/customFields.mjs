// The jira-cli custom fields of `run.sh file` (SPEC-actions F4 "Jira fields"), pure:
//   handoff.jira.custom       { <jira-cli custom name>: <fixed value> } sent as `--custom name=value`, names sorted;
//   handoff.jira.buildNumber  the jira-cli custom name that receives the case's Library build
//                             (server.libraryVersion), sent last. Configured but unresolved → the attempt refuses
//                             before any Jira call (buildNumberError), so no field is guessed.
// Only a dotted numeric build (as the console parser resolves it) counts, so the value cannot carry a second
// `key=value` pair into jira-cli's flag parser.
import { isResolved } from '../../../../../lib/qa-review/index.mjs'

const DOTTED = /^\d+(?:\.\d+)+$/

/** The case's resolved Library build (e.g. 11.6.1200.01647), else null. */
export const libraryVersionOf = (kase) => {
  const field = kase?.server?.libraryVersion
  if (!isResolved(field)) return null
  return typeof field.value === 'string' && DOTTED.test(field.value) ? field.value : null
}

/** null when the build number can be sent (or none is configured); else the reason naming the missing field. */
export const buildNumberError = (fields, kase) => {
  if (!fields.buildNumber || libraryVersionOf(kase) !== null) return null
  return `handoff.jira.buildNumber (${fields.buildNumber}) needs the case's Library build: server.libraryVersion is not resolved for ${kase.caseId}`
}

const pair = (name, value) => ['--custom', `${name}=${value}`]

/** `--custom name=value` per custom entry (names sorted), then the build number field when it has a version. */
export const customFlags = (fields, libraryVersion) => {
  const custom = fields.custom ?? {}
  const fixed = Object.keys(custom).sort().flatMap((name) => pair(name, custom[name]))
  return fields.buildNumber && libraryVersion ? [...fixed, ...pair(fields.buildNumber, libraryVersion)] : fixed
}
