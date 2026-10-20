// The `ai-qa/v1` results block (T13 spec (a), D10): one fenced block with info string `ai-qa`, holding JSON,
// written into a PR body by the AI that opened it. Anything else than exactly one well-formed block gives
// blank TC counts: `absent` (no block) or `invalid` with a reason. The block is published on GitHub, so a
// credential-looking value refuses it outright.
const FENCE = /^```ai-qa[ \t]*\r?\n([\s\S]*?)^```[ \t]*\r?$/gm
const KEYS = ['schema', 'kind', 'jira', 'tcsFixed', 'tcsNotFixed', 'jenkins', 'runDir']
const NOT_FIXED_KEYS = ['id', 'reason']
const KINDS = ['ai-fix', 'new-automation']
const TC_ID = /^[A-Za-z0-9_.-]{3,64}$/
const CREDENTIAL_WORD = /password|token|secret/i
const USERINFO_URL = /[a-z][a-z0-9+.-]*:\/\/[^/\s?#]*@/i

class InvalidBlock extends Error {}
const refuse = reason => { throw new InvalidBlock(reason) }
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const isText = value => typeof value === 'string' && value.trim() !== ''

const stringsIn = value => (typeof value === 'string' ? [value]
  : Array.isArray(value) || isObject(value) ? Object.values(value).flatMap(stringsIn) : [])

function refuseCredentials(json) {
  if (stringsIn(json).some(text => CREDENTIAL_WORD.test(text) || USERINFO_URL.test(text))) refuse('credential-like-value')
}

function refuseUnknownKeys(json) {
  const entries = Array.isArray(json.tcsNotFixed) ? json.tcsNotFixed.filter(isObject) : []
  if (Object.keys(json).some(key => !KEYS.includes(key)) ||
    entries.some(entry => Object.keys(entry).some(key => !NOT_FIXED_KEYS.includes(key)))) refuse('unknown-key')
}

const firstById = items => items.filter((item, index) => items.findIndex(other => other.id === item.id) === index)

function tcLists({ tcsFixed, tcsNotFixed }) {
  if (!Array.isArray(tcsFixed) || !Array.isArray(tcsNotFixed) ||
    !tcsNotFixed.every(entry => isObject(entry) && isText(entry.reason))) refuse('invalid-tcs')
  if (![...tcsFixed, ...tcsNotFixed.map(entry => entry.id)].every(id => typeof id === 'string' && TC_ID.test(id))) refuse('invalid-tc-id')
  const fixed = [...new Set(tcsFixed)]
  const notFixed = firstById(tcsNotFixed).map(({ id, reason }) => ({ id, reason }))
  if (notFixed.some(entry => fixed.includes(entry.id))) refuse('tc-in-both-lists')
  return { tcsFixed: fixed, tcsNotFixed: notFixed }
}

const isHttpUrl = value => { try { return ['http:', 'https:'].includes(new URL(value).protocol) } catch { return false } }
const isRelativePath = value => isText(value) && !/^(?:[/\\~]|[A-Za-z]:)/.test(value)

function optionalFields({ jira, jenkins, runDir }) {
  if (jira !== undefined && !isText(jira)) refuse('invalid-jira')
  if (jenkins !== undefined && !(Array.isArray(jenkins) && jenkins.every(isHttpUrl))) refuse('invalid-jenkins')
  if (runDir !== undefined && !isRelativePath(runDir)) refuse('invalid-run-dir')
  return { ...(jira === undefined ? {} : { jira }), ...(jenkins === undefined ? {} : { jenkins }),
    ...(runDir === undefined ? {} : { runDir }) }
}

function validBlock(text) {
  let json
  try { json = JSON.parse(text) } catch { refuse('invalid-json') }
  if (!isObject(json)) refuse('invalid-json')
  refuseCredentials(json)
  refuseUnknownKeys(json)
  if (json.schema !== 'ai-qa/v1') refuse('invalid-schema')
  if (!KINDS.includes(json.kind)) refuse('invalid-kind')
  const { tcsFixed, tcsNotFixed } = tcLists(json)
  return { state: 'valid', kind: json.kind, ...optionalFields(json), tcsFixed, tcsNotFixed }
}

export function parseResultsBlock(body) {
  const blocks = typeof body === 'string' ? [...body.matchAll(FENCE)].map(match => match[1]) : []
  if (blocks.length === 0) return { state: 'absent' }
  try {
    if (blocks.length > 1) refuse('multiple-blocks')
    return validBlock(blocks[0])
  } catch (error) {
    if (!(error instanceof InvalidBlock)) throw error
    return { state: 'invalid', reason: error.message }
  }
}
