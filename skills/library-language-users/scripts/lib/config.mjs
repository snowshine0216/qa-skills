// skills/library-language-users/scripts/lib/config.mjs
import { readFileSync } from 'node:fs'

// Each entry identifies a BASE language. A base may not yet be configured in the
// metadata, so the addable form carries its LCID: { name, lcid }. Shorthands: a bare
// string is a name, a bare number is an LCID.
function normalize(entry) {
  if (typeof entry === 'string' && entry.trim() !== '') return { name: entry }
  if (typeof entry === 'number') return { lcid: entry }
  if (entry && typeof entry === 'object') {
    const out = {}
    if (typeof entry.name === 'string' && entry.name.trim() !== '') out.name = entry.name
    if (typeof entry.lcid === 'number') out.lcid = entry.lcid
    if (out.name || out.lcid != null) return out
  }
  throw new Error(
    `Each language entry must be a base-language name (string), an LCID (number), or {name, lcid}; got ${JSON.stringify(entry)}`,
  )
}

export function parseLanguageConfig(raw) {
  let data
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw)
    } catch (e) {
      throw new Error(`Invalid language config JSON: ${e.message}`)
    }
  } else {
    data = raw
  }
  const list = data?.languages
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error('Language config must have a non-empty "languages" array')
  }
  return list.map(normalize)
}

export function loadLanguageConfig(path) {
  return parseLanguageConfig(readFileSync(path, 'utf8'))
}

// Parse the --languages CLI flag: comma-separated tokens, each a base-language name,
// an "name:lcid" pair (to add a base that may be missing), or a bare LCID.
function parseCliEntry(token) {
  const m = token.match(/^(.+):\s*(\d+)\s*$/)
  if (m) return { name: m[1].trim(), lcid: Number(m[2]) }
  if (/^\d+$/.test(token)) return Number(token)
  return token
}

export function parseCliLanguages(str) {
  const tokens = str
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '')
  return parseLanguageConfig({ languages: tokens.map(parseCliEntry) })
}
