// The `ai-qa/v1` results block (T13 spec (a), D10, amendment R2): one fenced block with info string `ai-qa`,
// holding JSON, written into a PR body by the AI that opened it. Anything else than exactly one well-formed
// block gives blank TC counts: `absent` (no block) or `invalid` with a reason. A malformed ai-qa fence is
// invalid, not absent; a block quoted inside a fence of four or more backticks is an example and ignored.
// The block is published on GitHub, so a secret-shaped value refuses it ('possible secret'); words alone
// (TokenRefresh_01, "login tokens expire") do not. The value is never echoed. A secret key may carry a
// prefix (DB_PASSWORD, webServerPassword, access_token), a closing quote ("password": ...) or be a --flag.
const KEYS = ['schema', 'kind', 'jira', 'tcsFixed', 'tcsNotFixed', 'jenkins', 'runDir']
const NOT_FIXED_KEYS = ['id', 'reason']
const KINDS = ['ai-fix', 'new-automation']
const TC_ID = /^[A-Za-z0-9_.-]{3,64}$/

const BLOCK_OPEN = /^```ai-qa[ \t]*$/
const BLOCK_CLOSE = /^```[ \t]*$/
const QUOTE_OPEN = /^ {0,3}(`{4,})/
const MALFORMED_OPENS = [
  [/^[ \t]+(?:`{3,}|~{3,})[ \t]*ai-qa\b/, 'indented-fence'],
  [/^~{3,}[ \t]*ai-qa\b/, 'tilde-fence'],
  [/^```[ \t]*ai-qa\b/, 'invalid-info-string'],
]

const SECRET_KEY = 'pass(?:word)?|passwd|pwd|secret|token|api[_-]?key|auth|credentials'
const SECRET_ASSIGNMENT = new RegExp(`(?:${SECRET_KEY})["']?\\s*[:=]\\s*\\S+`, 'i')
const SECRET_FLAG = new RegExp(`--[\\w.-]*(?:${SECRET_KEY})\\s+\\S+`, 'i')
const JENKINS_TOKEN = /\b11[0-9a-f]{32}\b/
const BEARER_TOKEN = /Bearer\s+\S{16,}/
const KEY_PREFIX = /(?:^|[^A-Za-z0-9])(?:ghp_|gho_|ghu_|ghs_|ghr_|github_pat_|glpat-|xox[abprs]-|sk-|sk_live_|rk_live_|AKIA|ASIA|AIza)[A-Za-z0-9_-]{12,}/
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----/
const USERINFO_URL = /[a-z][a-z0-9+.-]*:\/\/[^/\s?#]*@/i
const SECRET_SHAPES = [SECRET_ASSIGNMENT, SECRET_FLAG, KEY_PREFIX, JENKINS_TOKEN, BEARER_TOKEN, PRIVATE_KEY, USERINFO_URL]
const TOKEN_RUN = /[A-Za-z0-9+=_-]{32,}/g
class InvalidBlock extends Error {}
const refuse = reason => { throw new InvalidBlock(reason) }
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const isText = value => typeof value === 'string' && value.trim() !== ''

const stringsIn = value => (typeof value === 'string' ? [value]
  : Array.isArray(value) || isObject(value) ? Object.values(value).flatMap(stringsIn) : [])

const entropyOf = text => [...new Set(text)].reduce((bits, char) => {
  const share = text.split(char).length - 1
  return bits - (share / text.length) * Math.log2(share / text.length)
}, 0)
const classOf = char => (/[a-z]/.test(char) ? 'lower' : /[A-Z]/.test(char) ? 'upper' : /\d/.test(char) ? 'digit' : 'other')
const classChangeRate = text => [...text].slice(1).filter((char, index) => classOf(char) !== classOf(text[index])).length / (text.length - 1)

// A long run that mixes cases and digits, with high entropy and frequent class changes: random tokens
// change class about every other character, word-built ids (camel or snake case) about every third.
const isTokenLike = run => /[a-z]/.test(run) && /[A-Z]/.test(run) && /\d/.test(run) &&
  entropyOf(run) >= 3.5 && classChangeRate(run) >= 0.45

const looksSecret = text => SECRET_SHAPES.some(shape => shape.test(text)) || (text.match(TOKEN_RUN) ?? []).some(isTokenLike)

function refuseSecrets(json) {
  if (stringsIn(json).some(looksSecret)) refuse('possible secret')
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
  refuseSecrets(json)
  refuseUnknownKeys(json)
  if (json.schema !== 'ai-qa/v1') refuse('invalid-schema')
  if (!KINDS.includes(json.kind)) refuse('invalid-kind')
  const { tcsFixed, tcsNotFixed } = tcLists(json)
  return { state: 'valid', kind: json.kind, ...optionalFields(json), tcsFixed, tcsNotFixed }
}

const closingIndex = (lines, from, isClose) => {
  const offset = lines.slice(from).findIndex(isClose)
  return offset < 0 ? -1 : from + offset
}

// Every ai-qa fence in the body, outside quotes: `{ text }` for a well-formed one, `{ reason }` otherwise.
function fencesIn(body) {
  const lines = body.split(/\r?\n/)
  let fences = [], index = 0
  while (index < lines.length) {
    const quote = QUOTE_OPEN.exec(lines[index])
    if (quote) {
      const quoteClose = new RegExp(`^ {0,3}\`{${quote[1].length},}[ \\t]*$`)
      const end = closingIndex(lines, index + 1, line => quoteClose.test(line))
      index = end < 0 ? lines.length : end + 1
    } else if (BLOCK_OPEN.test(lines[index])) {
      const end = closingIndex(lines, index + 1, line => BLOCK_CLOSE.test(line))
      fences = [...fences, end < 0 ? { reason: 'unterminated-fence' } : { text: lines.slice(index + 1, end).join('\n') }]
      index = end < 0 ? lines.length : end + 1
    } else {
      const malformed = MALFORMED_OPENS.find(([pattern]) => pattern.test(lines[index]))
      if (malformed) fences = [...fences, { reason: malformed[1] }]
      index += 1
    }
  }
  return fences
}

export function parseResultsBlock(body) {
  const fences = typeof body === 'string' ? fencesIn(body) : []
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
