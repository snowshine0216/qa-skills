import { EXTENSION_KEYS, extensionFields } from './blockExtensions.mjs'
import { InvalidBlock, isObject, isRelativePath, isTcId, isText, refuse } from './blockFields.mjs'
import { fenceSpans, linesOf } from './fences.mjs'
import { holdsSecret } from './secretShapes.mjs'

// The `ai-qa/v1` results block: one fenced block with info string `ai-qa`, holding JSON, in a PR body.
// Format and rules come from the retired results-block parser (tag pre-qa-progress-retirement; T13 spec
// (a), D10, amendment R2) so writer and readers agree. Anything other than exactly one well-formed block
// gives `absent` (no block) or `invalid` with a reason; a secret-shaped value refuses it as
// 'possible secret' and is never echoed. Extended backward-compatibly with optional fields
// (blockExtensions.mjs); a valid result now also echoes `schema`.
export const SCHEMA = 'ai-qa/v1'
const BASE_KEYS = ['schema', 'kind', 'jira', 'tcsFixed', 'tcsNotFixed', 'jenkins', 'runDir']
const KEYS = [...BASE_KEYS, ...EXTENSION_KEYS]
const NOT_FIXED_KEYS = ['id', 'reason']
const KINDS = ['ai-fix', 'new-automation']

function refuseUnknownKeys(json) {
  const entries = Array.isArray(json.tcsNotFixed) ? json.tcsNotFixed.filter(isObject) : []
  if (Object.keys(json).some(key => !KEYS.includes(key)) ||
    entries.some(entry => Object.keys(entry).some(key => !NOT_FIXED_KEYS.includes(key)))) refuse('unknown-key')
}

const firstById = items => items.filter((item, index) => items.findIndex(other => other.id === item.id) === index)

function tcLists({ tcsFixed, tcsNotFixed }) {
  if (!Array.isArray(tcsFixed) || !Array.isArray(tcsNotFixed) ||
    !tcsNotFixed.every(entry => isObject(entry) && isText(entry.reason))) refuse('invalid-tcs')
  if (![...tcsFixed, ...tcsNotFixed.map(entry => entry.id)].every(isTcId)) refuse('invalid-tc-id')
  const fixed = [...new Set(tcsFixed)]
  const notFixed = firstById(tcsNotFixed).map(({ id, reason }) => ({ id, reason }))
  if (notFixed.some(entry => fixed.includes(entry.id))) refuse('tc-in-both-lists')
  return { tcsFixed: fixed, tcsNotFixed: notFixed }
}

const isHttpUrl = value => { try { return ['http:', 'https:'].includes(new URL(value).protocol) } catch { return false } }

function optionalFields({ jira, jenkins, runDir }) {
  if (jira !== undefined && !isText(jira)) refuse('invalid-jira')
  if (jenkins !== undefined && !(Array.isArray(jenkins) && jenkins.every(isHttpUrl))) refuse('invalid-jenkins')
  if (runDir !== undefined && !isRelativePath(runDir)) refuse('invalid-run-dir')
  return { ...(jira === undefined ? {} : { jira }), ...(jenkins === undefined ? {} : { jenkins }),
    ...(runDir === undefined ? {} : { runDir }) }
}

function parseJson(text) {
  try {
    const json = JSON.parse(text)
    return isObject(json) ? json : refuse('invalid-json')
  } catch (error) {
    if (error instanceof InvalidBlock) throw error
    return refuse('invalid-json')
  }
}

function validBlock(text) {
  const json = parseJson(text)
  if (holdsSecret(json)) refuse('possible secret')
  refuseUnknownKeys(json)
  if (json.schema !== SCHEMA) refuse('invalid-schema')
  if (!KINDS.includes(json.kind)) refuse('invalid-kind')
  const { tcsFixed, tcsNotFixed } = tcLists(json)
  return { state: 'valid', schema: SCHEMA, kind: json.kind, ...optionalFields(json), tcsFixed, tcsNotFixed,
    ...extensionFields(json) }
}

export function parseResultsBlock(body) {
  const fences = typeof body === 'string' ? fenceSpans(linesOf(body)) : []
  if (fences.length === 0) return { state: 'absent' }
  try {
    if (fences.length > 1) refuse('multiple-blocks')
    if (fences[0].reason) refuse(fences[0].reason)
    return validBlock(fences[0].text)
  } catch (error) {
    if (!(error instanceof InvalidBlock)) throw error
    return { state: 'invalid', reason: error.message }
  }
}
