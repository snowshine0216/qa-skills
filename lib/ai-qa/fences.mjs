// Locates `ai-qa` fences in a PR body (format of the retired results-block parser, tag
// pre-qa-progress-retirement). A block quoted inside a fence of four or more backticks is an example
// and skipped; a malformed ai-qa opener (indented, tilde, extra info string) is reported with a reason.
const BLOCK_OPEN = /^```ai-qa[ \t]*$/
const BLOCK_CLOSE = /^```[ \t]*$/
const QUOTE_OPEN = /^ {0,3}(`{4,})/
const MALFORMED_OPENS = [
  [/^[ \t]+(?:`{3,}|~{3,})[ \t]*ai-qa\b/, 'indented-fence'],
  [/^~{3,}[ \t]*ai-qa\b/, 'tilde-fence'],
  [/^```[ \t]*ai-qa\b/, 'invalid-info-string'],
]

const closingIndex = (lines, from, isClose) => {
  const offset = lines.slice(from).findIndex(isClose)
  return offset < 0 ? -1 : from + offset
}

const quoteEnd = (lines, index, ticks) => {
  const quoteClose = new RegExp(`^ {0,3}\`{${ticks},}[ \\t]*$`)
  const end = closingIndex(lines, index + 1, line => quoteClose.test(line))
  return end < 0 ? lines.length : end + 1
}

// One step of the scan at `index`: the span found there (if any) and where to continue.
function stepAt(lines, index) {
  const quote = QUOTE_OPEN.exec(lines[index])
  if (quote) return { next: quoteEnd(lines, index, quote[1].length) }
  if (BLOCK_OPEN.test(lines[index])) {
    const end = closingIndex(lines, index + 1, line => BLOCK_CLOSE.test(line))
    if (end < 0) return { span: { start: index, end: lines.length - 1, reason: 'unterminated-fence' }, next: lines.length }
    return { span: { start: index, end, text: lines.slice(index + 1, end).join('\n') }, next: end + 1 }
  }
  const malformed = MALFORMED_OPENS.find(([pattern]) => pattern.test(lines[index]))
  return { ...(malformed ? { span: { start: index, end: index, reason: malformed[1] } } : {}), next: index + 1 }
}

/**
 * Every ai-qa fence outside quotes, as line spans: `{ start, end, text }` for a well-formed block,
 * `{ start, end, reason }` otherwise. Lines are the body split on LF or CRLF.
 */
export function fenceSpans(lines) {
  // A loop, not recursion: a long body must not exhaust the stack. The locals never escape.
  let spans = []
  for (let index = 0; index < lines.length;) {
    const { span, next } = stepAt(lines, index)
    if (span) spans = [...spans, span]
    index = next
  }
  return spans
}

export const linesOf = body => body.split(/\r?\n/)
