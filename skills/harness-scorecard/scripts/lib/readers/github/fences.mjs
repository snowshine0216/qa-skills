// Every `ai-qa` fence in a PR body, outside quoted examples. Pure. Ported unchanged in behavior from
// the retired qa-progress results-block parser: `{ text }` for a well-formed fence, `{ reason }` for a
// malformed one (indented, ~~~, an extra info-string word, unterminated). A fence of four or more
// backticks quotes an example and everything inside it is skipped.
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

// One step of the scan at `index`: the fence found there (if any) and where to continue.
const stepAt = (lines, index) => {
  const quote = QUOTE_OPEN.exec(lines[index])
  if (quote) {
    const quoteClose = new RegExp(`^ {0,3}\`{${quote[1].length},}[ \\t]*$`)
    const end = closingIndex(lines, index + 1, (line) => quoteClose.test(line))
    return { fence: null, next: end < 0 ? lines.length : end + 1 }
  }
  if (BLOCK_OPEN.test(lines[index])) {
    const end = closingIndex(lines, index + 1, (line) => BLOCK_CLOSE.test(line))
    const fence = end < 0 ? { reason: 'unterminated-fence' } : { text: lines.slice(index + 1, end).join('\n') }
    return { fence, next: end < 0 ? lines.length : end + 1 }
  }
  const malformed = MALFORMED_OPENS.find(([pattern]) => pattern.test(lines[index]))
  return { fence: malformed ? { reason: malformed[1] } : null, next: index + 1 }
}

// A loop, not recursion: a PR body may hold tens of thousands of lines.
export const fencesIn = (body) => {
  const lines = body.split(/\r?\n/)
  let found = []
  for (let index = 0; index < lines.length;) {
    const { fence, next } = stepAt(lines, index)
    found = fence ? [...found, fence] : found
    index = next
  }
  return found
}
