// PURE: does WDIO spec source read the run's --params.credentials (the Jenkins
// Tester)? webServerUsername / webServerPassword are web-server basic auth, not
// the Tester, so a spec that reads only those still counts as pinned.
// customCredentials() (tests/wdio/constants/index.js) derives its username from
// browsers.params.credentials.username, so calling it is a run-credentials read.

const DOT = String.raw`\??\.`
const HOST = String.raw`\b(?:browsers|browser(?:${DOT}options)?)`
const CREDENTIALS = String.raw`(?:${DOT}credentials\b|\[\s*['"]credentials['"]\s*\])`
const WEB_SERVER_ONLY = String.raw`(?!${DOT}webServer(?:Username|Password)\b)`

const RUN_CREDENTIAL_PATTERNS = Object.freeze([
  new RegExp(`${HOST}${DOT}params${CREDENTIALS}${WEB_SERVER_ONLY}`),
  new RegExp(String.raw`\{[^}]*\bcredentials\b[^}]*\}\s*=\s*${HOST}${DOT}params\b`),
  /\bcustomCredentials\s*\(/,
])

// Block comments, then `//` line comments not preceded by `:` (keeps https://).
const BLOCK_COMMENT = /\/\*[\s\S]*?\*\//g
const LINE_COMMENT = /(^|[^:])\/\/[^\n]*/gm

function stripComments(source) {
  return source.replace(BLOCK_COMMENT, ' ').replace(LINE_COMMENT, '$1')
}

export function readsRunCredentials(source) {
  if (typeof source !== 'string' || source === '') return false
  const code = stripComments(source)
  return RUN_CREDENTIAL_PATTERNS.some((pattern) => pattern.test(code))
}
