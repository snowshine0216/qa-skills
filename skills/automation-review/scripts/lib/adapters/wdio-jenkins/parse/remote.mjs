// Git remote lines → `{ kind, url, line }`; the remote of one checkout block;
// URL userinfo redaction. A checkout's block runs from just after the previous
// `Checking out Revision` line to its own. Pure.
import { toLines } from './lines.mjs'

const SHAPES = Object.freeze([
  ['fetching', /^Fetching upstream changes from (\S+)/],
  ['config', /^\s*> git config remote\.origin\.url (\S+)/],
  ['cloning', /^Cloning repository (\S+)/],
  ['fetch', /^\s*> git fetch\b.*? -- (\S+) \+refs\//],
])

// A remote name (`origin`) is not a URL: keep only tokens with `:` or `/`.
const isUrl = (token) => /[:/]/.test(token)

const remoteOfLine = (text, line) => {
  const hit = SHAPES.map(([kind, re]) => [kind, re.exec(text)]).find(([, m]) => m && isUrl(m[1]))
  return hit ? [{ kind: hit[0], url: hit[1][1], line }] : []
}

/** @returns {{ kind: 'fetching'|'config'|'cloning'|'fetch', url: string, line: number }[]} */
export const parseRemotes = (raw) => toLines(raw).flatMap((text, i) => remoteOfLine(text, i + 1))

/** Drop the userinfo of a scheme URL (`https://user:pw@host/…` → `https://host/…`); scp-like URLs stay. */
export const redactUrl = (url) => url.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^\s/@]*@/i, '$1')

/**
 * The remote of checkout `pick`: the last remote line of its block, preferring the
 * `Fetching upstream` / `git config` / `Cloning` lines over a `git fetch` line.
 * @returns {{ url: string, line: number } | null}
 */
export const checkoutRemote = (remotes, checkouts, pick) => {
  if (!pick) return null
  const from = checkouts.filter((c) => c.line < pick.line).at(-1)?.line ?? 0
  const block = remotes.filter((r) => r.line > from && r.line < pick.line)
  const primary = block.filter((r) => r.kind !== 'fetch')
  const chosen = (primary.length > 0 ? primary : block).at(-1)
  return chosen ? { url: redactUrl(chosen.url), line: chosen.line } : null
}
