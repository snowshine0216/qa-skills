// The results block is published on GitHub, so a secret-shaped value refuses it; words alone
// (TokenRefresh_01, "login tokens expire") do not. A secret key may carry a prefix (DB_PASSWORD,
// webServerPassword, access_token), a closing quote ("password": ...) or be a --flag.
// Ported unchanged from the retired results-block parser (tag pre-qa-progress-retirement).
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

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)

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

/** True when any string value anywhere in `json` is secret-shaped. Keys are not inspected. */
export const holdsSecret = json => stringsIn(json).some(looksSecret)
