// The failure "shape" used to group cases for the judge. Pure. Much coarser than the
// adapter's signature (which feeds the known registry and carry-forward and stays as it
// is): screenshot names → SHOT, URLs → URL, quoted selector bodies → SEL, other quoted
// strings → "…", numbers → #, whitespace collapsed, lower case.

const SCREENSHOT_NAME = /screenshot\s+(["'`])(?:(?!\1).)*(?:\1|$)/g
const URL_TOKEN = /\b(?:https?|ftp|file):\/\/[^\s"'`)]+/g
// Double, backtick or single quoted (a single quote opens only after a non-word character, so
// "can't" stays); an unterminated quote (a cut message) runs to the end.
const QUOTED = /"[^"]*(?:"|$)|`[^`]*(?:`|$)|(?<!\w)'[^']*(?:'|$)/g
const SELECTOR = /^\s*(?:\.?\/\/|\/|\(\/|[#.][a-z_-]|\[)|@class|\[@|contains\(/i
const TRAILING_PUNCTUATION = /[.,;:]+$/

const urlToken = (match) => `URL${(TRAILING_PUNCTUATION.exec(match) ?? [''])[0]}`
const quotedToken = (match) => (SELECTOR.test(match.slice(1).replace(/["'`]$/, '')) ? 'SEL' : '"…"')

/** The first failure message normalized for judge grouping. */
export const shapeOf = (message) => String(message ?? '')
  .toLowerCase()
  .replace(SCREENSHOT_NAME, 'screenshot SHOT')
  .replace(URL_TOKEN, urlToken)
  .replace(QUOTED, quotedToken)
  .replace(/\d+/g, '#')
  .replace(/\s+/g, ' ')
  .trim()
