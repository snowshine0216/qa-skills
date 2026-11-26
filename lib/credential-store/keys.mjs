// Pure parts of the credential store: key names, the managed `.env` block, merging.
// Values are written as "<value>" with no escaping: lib/env.mjs loadDotenv takes the text after the
// first `=` and strips one leading and one trailing quote, so this form reads back exactly (inner
// quotes, #, = and $ included). A value with a line break cannot be stored (isStorable).
export const BLOCK_START = '# >>> automation-review credentials (managed) >>>'
export const BLOCK_END = '# <<< automation-review credentials <<<'

const clean = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '_')

/** AREVIEW_CRED_<HOST>_<USER>_PASS; the host carries no port. */
export const credentialKey = ({ host, user }) => `AREVIEW_CRED_${clean(String(host ?? '').replace(/:\d+$/, ''))}_${clean(user)}_PASS`

/** The host name (no port) of a URL, '' when it is not one. */
export const hostOf = (url) => {
  try {
    return new URL(String(url)).hostname
  } catch {
    return ''
  }
}

export const isStorable = (value) => typeof value === 'string' && value !== '' && !/[\r\n]/.test(value)

const unquote = (raw) => raw.replace(/^["']|["']$/g, '')

/** One `KEY=value` line as lib/env.mjs reads it, else null. */
export const parseLine = (line) => {
  const trimmed = line.trim()
  if (!trimmed || trimmed.startsWith('#')) return null
  const eq = trimmed.indexOf('=')
  return eq === -1 ? null : { key: trimmed.slice(0, eq).trim(), value: unquote(trimmed.slice(eq + 1).trim()) }
}

export const parseLines = (text) => text.split('\n').map(parseLine).filter(Boolean)

/** { before, entries, after, hasBlock }: before + block + after reproduces the text byte for byte. */
export const parseBlock = (envText) => {
  const start = envText.indexOf(BLOCK_START)
  const end = start === -1 ? -1 : envText.indexOf(BLOCK_END, start)
  if (end === -1) return { before: envText, entries: [], after: '', hasBlock: false }
  const lineEnd = envText.indexOf('\n', end)
  const stop = lineEnd === -1 ? envText.length : lineEnd + 1
  const body = envText.slice(start + BLOCK_START.length, end)
  return { before: envText.slice(0, start), entries: parseLines(body), after: envText.slice(stop), hasBlock: true }
}

export const renderBlock = (entries) =>
  `${[BLOCK_START, ...entries.map((e) => `${e.key}="${e.value}"`), BLOCK_END].join('\n')}\n`

/** The whole file text with the block replaced (or appended when there was none). */
export const withBlock = (envText, entries) => {
  const parsed = parseBlock(envText)
  if (parsed.hasBlock) return `${parsed.before}${renderBlock(entries)}${parsed.after}`
  const gap = envText === '' ? '' : envText.endsWith('\n') ? '\n' : '\n\n'
  return `${envText}${gap}${renderBlock(entries)}`
}

/** @returns {{ entries: {key,value}[], changed: {key, action}[] }} an unchanged value is no change */
export const mergeEntries = (existing, incoming) =>
  incoming.reduce((acc, { key, value }) => {
    const at = acc.entries.findIndex((e) => e.key === key)
    if (at === -1) return { entries: [...acc.entries, { key, value }], changed: [...acc.changed, { key, action: 'added' }] }
    if (acc.entries[at].value === value) return acc
    return {
      entries: acc.entries.map((e, i) => (i === at ? { key, value } : e)),
      changed: [...acc.changed.filter((c) => c.key !== key), { key, action: 'rotated' }],
    }
  }, { entries: existing, changed: [] })
