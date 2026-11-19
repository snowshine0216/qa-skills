// `+ npm run regression-CI -- …` → run environment. Passwords are marked secret. Pure.
// Afternoon jobs use `regression-ABA` / `regression-CI-HQ`; any `regression-<suite>` is accepted.
// Only this line is read: artifact-repo logins and other password lines are ignored.
import { toLines } from './lines.mjs'

const ENV_LINE = /(?:^|\s)npm run regression-[A-Za-z0-9_-]+\s+--(?=\s|$)(.*)$/
const TOKEN = /(?:[^\s'"]+|'[^']*'|"[^"]*")+/g
const QUOTED = /'([^']*)'|"([^"]*)"/g

/** Shell-like split: whitespace separates, single/double quotes group and are removed. */
export const tokenizeArgs = (text) =>
  (text.match(TOKEN) ?? []).map((t) => t.replace(QUOTED, (_, s, d) => s ?? d))

const toArgMap = (tokens) =>
  Object.fromEntries(
    tokens
      .filter((t) => t.startsWith('--') && t.includes('='))
      .map((t) => [t.slice(2, t.indexOf('=')), t.slice(t.indexOf('=') + 1)]),
  )

const plain = (args, key) => args[key] ?? null
const secret = (args, key) => (key in args ? { value: args[key], secret: true } : null)

const toEnv = (args, line) => ({
  baseUrl: plain(args, 'baseUrl'),
  ciUser: plain(args, 'params.credentials.username'),
  ciPassword: secret(args, 'params.credentials.password'),
  webServerUser: plain(args, 'params.credentials.webServerUsername'),
  webServerPassword: secret(args, 'params.credentials.webServerPassword'),
  branch: plain(args, 'branch'),
  productBuild: plain(args, 'save2DB.buildNumber'),
  configXml: plain(args, 'xml'),
  line,
})

/** First `npm run regression-CI -- …` line → env object, or null when absent. */
export const parseEnvLine = (raw) => {
  const lines = toLines(raw)
  const index = lines.findIndex((text) => ENV_LINE.test(text))
  if (index < 0) return null
  const [, rest] = ENV_LINE.exec(lines[index])
  return toEnv(toArgMap(tokenizeArgs(rest)), index + 1)
}
