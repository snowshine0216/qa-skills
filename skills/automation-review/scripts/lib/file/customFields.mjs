// The custom fields of `run.sh file` (SPEC-actions F4 "Jira fields"), pure:
//   handoff.jira.custom       { <jira-cli custom name>: <fixed value> }, names sorted;
//   handoff.jira.buildNumber  the jira-cli custom name that receives the case's Library build
//                             (server.libraryVersion), last. Configured but unresolved → the attempt refuses
//                             before any Jira call (buildNumberError), so no field is guessed.
// Each name is mapped to its field id and datatype through the operator's jira-cli config (file/jiraConfig.mjs) and
// serialized the way Jira's create API takes it: option → { value }, version → { name }, string → string, number →
// number. An unknown name or any other datatype refuses (customFieldValues errors), before any Jira call.
import { isResolved } from '../../../../../lib/qa-review/index.mjs'
import { jiraFieldName } from './jiraConfig.mjs'

const DOTTED = /^\d+(?:\.\d+)+$/
const NUMBER = /^-?\d+(?:\.\d+)?$/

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

/** [name, value] per custom entry (names sorted), then the build number field when it has a version. */
export const customEntries = (fields, libraryVersion) => {
  const custom = fields.custom ?? {}
  const fixed = Object.keys(custom).sort().map((name) => [name, custom[name]])
  return fields.buildNumber && libraryVersion ? [...fixed, [fields.buildNumber, libraryVersion]] : fixed
}

const SERIALIZE = Object.freeze({
  option: (value) => ({ value }),
  version: (value) => ({ name: value }),
  string: (value) => value,
  number: (value) => (NUMBER.test(value) ? Number(value) : undefined),
})

const label = (name, key) => `handoff.jira custom field ${name}${key ? ` (${key})` : ''}`

// { key, value } of one entry, or { error } naming it.
const resolveEntry = ([name, value], config) => {
  const field = config.find((f) => jiraFieldName(f.name) === name)
  if (!field) return { error: `${label(name)}: no such custom field in the jira-cli config (issue.fields.custom)` }
  const serialize = SERIALIZE[field.datatype]
  if (!serialize) return { error: `${label(name, field.key)}: datatype ${field.datatype} is not supported (${Object.keys(SERIALIZE).join(', ')})` }
  const sent = serialize(value)
  return sent === undefined ? { error: `${label(name, field.key)}: ${value} is not a number` } : { key: field.key, value: sent }
}

/** { ok: true, values: { <field id>: <serialized> } } | { ok: false, errors } for the entries against the config fields. */
export const customFieldValues = (entries, config) => {
  const resolved = entries.map((entry) => resolveEntry(entry, config))
  const errors = resolved.filter((r) => r.error).map((r) => r.error)
  if (errors.length > 0) return { ok: false, errors }
  return { ok: true, values: Object.fromEntries(resolved.map((r) => [r.key, r.value])) }
}
