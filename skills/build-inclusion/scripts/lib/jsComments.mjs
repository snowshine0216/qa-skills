// Pure: strip JS comments with a small tokenizer that skips string, template
// and regex literals, so `//` or `/*` inside a literal is never a comment.
// Regex vs division is decided by the previous significant token (the usual
// heuristic); a "regex" that does not close on its line is read as division.

const REGEX_KEYWORDS = new Set([
  'return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void',
  'throw', 'case', 'do', 'else', 'yield', 'await',
])
const WORD = /[A-Za-z0-9_$]/
const VALUE_END = new Set([')', ']'])

// Index just past a ' or " string; such strings cannot span lines.
function quotedEnd(src, i) {
  for (let j = i + 1; j < src.length; j += 1) {
    if (src[j] === '\\') { j += 1; continue }
    if (src[j] === src[i]) return j + 1
    if (src[j] === '\n') return j
  }
  return src.length
}

// Index just past a regex literal and its flags, or -1 when it does not close
// on this line (then the `/` was division after all).
function regexEnd(src, i) {
  let inClass = false
  for (let j = i + 1; j < src.length; j += 1) {
    const ch = src[j]
    if (ch === '\n') return -1
    if (ch === '\\') { j += 1; continue }
    if (ch === '[') inClass = true
    else if (ch === ']') inClass = false
    else if (ch === '/' && !inClass) return flagsEnd(src, j + 1)
  }
  return -1
}

function flagsEnd(src, i) {
  let j = i
  while (j < src.length && /[A-Za-z]/.test(src[j])) j += 1
  return j
}

function wordEnd(src, i) {
  let j = i
  while (j < src.length && WORD.test(src[j])) j += 1
  return j
}

function commentEnd(src, i) {
  if (src[i + 1] === '/') {
    const nl = src.indexOf('\n', i)
    return nl < 0 ? src.length : nl
  }
  const close = src.indexOf('*/', i + 2)
  return close < 0 ? src.length : close + 2
}

// Template literal from the backtick at `i`: { text, end }. `${...}` bodies
// are code, so comments inside them are stripped and nesting is honoured.
function scanTemplate(src, i) {
  const parts = ['`']
  let j = i + 1
  while (j < src.length) {
    if (src[j] === '\\') { parts.push(src.slice(j, j + 2)); j += 2; continue }
    if (src[j] === '`') return { text: `${parts.join('')}\``, end: j + 1 }
    if (src[j] === '$' && src[j + 1] === '{') {
      const inner = scanCode(src, j + 2, true)
      parts.push(`\${${inner.text}}`)
      j = inner.end
      continue
    }
    parts.push(src[j])
    j += 1
  }
  return { text: parts.join(''), end: src.length }
}

const literal = (src, i, end) => ({ text: src.slice(i, end), end, regexOk: false })

// One token at `i` given whether a regex may start here:
// { text, end, regexOk } where regexOk is the state after this token, or
// null to keep the previous state (whitespace and comments).
function token(src, i, regexOk) {
  const ch = src[i]
  if (ch === '/' && (src[i + 1] === '/' || src[i + 1] === '*')) {
    return { text: src[i + 1] === '*' ? ' ' : '', end: commentEnd(src, i), regexOk: null }
  }
  if (/\s/.test(ch)) return { text: ch, end: i + 1, regexOk: null }
  if (ch === '"' || ch === "'") return literal(src, i, quotedEnd(src, i))
  if (ch === '`') {
    const t = scanTemplate(src, i)
    return { text: t.text, end: t.end, regexOk: false }
  }
  if (ch === '/' && regexOk) {
    const end = regexEnd(src, i)
    if (end > 0) return literal(src, i, end)
  }
  if (WORD.test(ch)) {
    const end = wordEnd(src, i)
    return { text: src.slice(i, end), end, regexOk: REGEX_KEYWORDS.has(src.slice(i, end)) }
  }
  return { text: ch, end: i + 1, regexOk: !VALUE_END.has(ch) }
}

// Code from `start`; when `nested`, stop at the `}` closing a template `${`.
function scanCode(src, start, nested) {
  const parts = []
  let i = start
  let depth = 0
  let regexOk = true
  while (i < src.length) {
    if (nested && src[i] === '}' && depth === 0) return { text: parts.join(''), end: i + 1 }
    if (src[i] === '{') depth += 1
    if (src[i] === '}') depth -= 1
    const t = token(src, i, regexOk)
    parts.push(t.text)
    i = t.end
    if (t.regexOk !== null) regexOk = t.regexOk
  }
  return { text: parts.join(''), end: src.length }
}

export function stripComments(src) {
  return scanCode(String(src ?? ''), 0, false).text
}
