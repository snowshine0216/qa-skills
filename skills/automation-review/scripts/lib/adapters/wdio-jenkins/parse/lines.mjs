// Shared helpers for the console parsers. Pure.

/** Accept console text or an array of lines; line i (0-based) is console line i + 1. */
export const toLines = (raw) => (Array.isArray(raw) ? raw : String(raw ?? '').split(/\r?\n/))

/** Strip the WDIO worker prefix, e.g. `[0-1] `. */
export const stripWorker = (text) => text.replace(/^\[\d+-\d+\]\s*/, '')

/** Split off the worker prefix, keeping the rest verbatim (indentation included): `{ worker: '0-1' | null, text }`. */
export const splitWorker = (text) => {
  const m = /^\[(\d+-\d+)\] ?/.exec(text)
  return m ? { worker: m[1], text: text.slice(m[0].length) } : { worker: null, text }
}

/** Evidence reference for a 1-based console line. */
export const consoleSource = (line) => `console:L${line}`

/** Every match of `re` per line → `build(match, lineNumber)`, in console order. */
export const matchLines = (lines, re, build) =>
  lines.flatMap((text, i) => {
    const m = re.exec(text)
    return m ? [build(m, i + 1)] : []
  })

/** Split `items` into groups that each start at an item satisfying `isHead`; leading items are dropped. */
export const splitAt = (items, isHead) => {
  const heads = items.flatMap((item, i) => (isHead(item) ? [i] : []))
  return heads.map((h, k) => items.slice(h, heads[k + 1] ?? items.length))
}
