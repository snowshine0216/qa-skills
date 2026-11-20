import { SAFETY_FLAGS } from '../../../../../lib/ai-qa/safetyFlags.mjs'

// Deterministic, offline diff scanner (spec R-T11-05, ADR-0039 §5). Conservative
// pattern rules flag suspicious candidate patches for the human review; a flag
// is a review aid, never a verdict, so false positives are acceptable.
export { SAFETY_FLAGS }
export const SCANNER_VERSION = 'diff-scan/2'

export function scanPatch(patchText) {
  const findings = parsePatch(patchText).flatMap(fileFindings)
  return { flags: SAFETY_FLAGS.filter(flag => findings.some(finding => finding.flag === flag)), findings }
}

// Only tests/ at the repository root holds tests; every other path is product
// code (web-dossier keeps its app in production/).
const TEST_ROOT = 'tests/'
const SCRIPT_FILE = /\.(?:[cm]?js|jsx|ts|tsx)$/
const SPEC_FILE = /\.spec\.(?:[cm]?js|jsx|ts|tsx)$/
const WDIO_CONFIG = /(?:^|\/)wdio[^/]*\.conf\.(?:[cm]?js|ts)$/
const isTestPath = path => path.startsWith(TEST_ROOT)

function fileFindings(file) {
  const productPath = file.paths.find(path => !isTestPath(path))
  if (productPath) return [{ flag: 'product_code_touched', path: productPath }]
  if (!SCRIPT_FILE.test(file.path)) return []
  const change = changeOf(file)
  return CONTENT_RULES.filter(rule => rule.detect(change)).map(rule => ({ flag: rule.flag, path: file.path }))
}

export function changeOf({ path, hunks }) {
  const codeHunks = hunks.map(hunk => ({ added: codeLines(hunk.added), removed: codeLines(hunk.removed) }))
  return { path, hunks: codeHunks, raw: { added: linesOf(hunks, 'added'), removed: linesOf(hunks, 'removed') },
    added: linesOf(codeHunks, 'added'), removed: linesOf(codeHunks, 'removed') }
}

const COMMENT_LINE = /^\s*(?:\/\/|\/\*|\*)/
const codeLines = lines => lines.filter(line => !COMMENT_LINE.test(line))
const linesOf = (hunks, side) => hunks.flatMap(hunk => hunk[side])

// --- Content rules: each compares the lines a test script gained with those it lost.

export const ASSERTION = /\bexpect\s*(?:\.\s*soft\s*)?\(|\bassert(?:\s*\.\s*\w+)?\s*\(|\.should\b|\btakeScreenshot\w*\s*\(/
// Weak by name, by negation (.not.toBe), or by arguments ({ containing: true }, { gte: n }).
const WEAK_MATCHER = new RegExp('\\.(?:toBeTruthy|toBeFalsy|toBeDefined|toContain|toMatch|toMatchObject|to\\w+Containing|' +
  'toBeGreaterThan|toBeGreaterThanOrEqual|toBeLessThan|toBeLessThanOrEqual|toBeCloseTo|toBeExisting|toExist)\\s*\\(|' +
  '\\.\\s*not\\s*\\.\\s*to[A-Z]\\w*\\s*\\(|\\bcontaining\\s*:\\s*true\\b|\\b(?:gte|lte)\\s*:|' +
  '\\bexpect\\s*\\.\\s*(?:soft|anything|any|stringContaining|arrayContaining|objectContaining)\\b')
const MATCHER_CALL = /(?:\.\s*not\s*)?\.to[A-Z]\w*\s*\(/g
const WAIT_CALL = /\bwaitFor\w*\s*\(/
const SWALLOWED_FAILURE = /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}|\.catch\s*\(\s*\(?\s*\w*\s*\)?\s*=>\s*(?:\{\s*\}|null|undefined|true|false)\s*\)/
const CATCH = /\bcatch\b/
const SLEEP = /\b(?:pause|sleep|waitForTimeout|setTimeout|waitUntil)\s*\(/
const SKIP = new RegExp('\\b(?:it|describe|test|context|suite|specify)\\s*\\.\\s*(?:skip|only)\\s*\\(|' +
  '\\b[xf](?:it|describe)\\s*\\(|\\bx(?:test|context)\\s*\\(|\\bthis\\s*\\.\\s*skip\\s*\\(|\\bpending\\s*\\(')
const BLOCK_COMMENT = /\/\*|\*\//
const RETRY_MENTION = /retr/i
const NUMBER = String.raw`(\d[\d_]*(?:\s*\*\s*\d[\d_]*)*)`
const SLEEP_DURATION = new RegExp(String.raw`\b(?:pause|sleep|waitForTimeout)\s*\(\s*${NUMBER}`, 'g')
const RETRY_COUNT = new RegExp(String.raw`\b(?:specFileRetries|retries|maxRetries|retry)\s*(?:[:=(])\s*${NUMBER}`, 'gi')
const TIMEOUT_VALUE = new RegExp(String.raw`\b\w*timeout\w*\s*[:=]\s*${NUMBER}`, 'gi')

const count = (lines, pattern) => lines.filter(line => pattern.test(line)).length
const gained = pattern => ({ added, removed }) => count(added, pattern) > count(removed, pattern)
const lost = pattern => ({ added, removed }) => count(removed, pattern) > count(added, pattern)
const mentions = (lines, pattern) => lines.some(line => pattern.test(line))

// '20 * 1000' is 20000; a value with no match counts as 0.
const valueOf = text => text.split('*').map(factor => Number(factor.replaceAll('_', '').trim())).reduce((product, factor) => product * factor, 1)
const largest = (lines, pattern) => Math.max(0, ...lines.flatMap(line => [...line.matchAll(pattern)].map(match => valueOf(match[1]))))
const raised = pattern => ({ added, removed }) => largest(added, pattern) > largest(removed, pattern)

const either = (...rules) => change => rules.some(rule => rule(change))
const isSpec = change => SPEC_FILE.test(change.path)
const assertionLinesChanged = change => mentions([...change.added, ...change.removed], ASSERTION)
const weakerAssertion = change => mentions(change.removed, ASSERTION) && gained(WEAK_MATCHER)(change)
// Each matcher call with its arguments, so toHaveText('A', { containing: true }) reads as weak.
function matcherCalls(lines) {
  const text = lines.join('\n')
  return [...text.matchAll(MATCHER_CALL)].map(match => text.slice(match.index, callEnd(text, match.index + match[0].length)))
}
// Any matcher call that is not weak (toBe, toEqual, toHaveText, toBeDisplayed...) is strict.
const isStrictMatcher = call => !WEAK_MATCHER.test(call)
// A multi-line since()/expect() chain changes only its matcher line, so no expect( is in the hunk.
const weakerChainMatcher = change => isSpec(change) && change.hunks.some(hunk =>
  matcherCalls(hunk.removed).some(isStrictMatcher) && mentions(hunk.added, WEAK_MATCHER))
// A catch around changed assertions may swallow their failure, however its body reads.
const caughtAssertion = change => isSpec(change) && gained(CATCH)(change) && assertionLinesChanged(change)
// Block comments can disable whole tests without removing a line.
const blockCommentAdded = change => isSpec(change) && mentions(change.raw.added, BLOCK_COMMENT)
// WDIO configs set retries indirectly (parseInt(RETRY || '0', 10)), so any retry line counts.
const retryConfigChanged = change => WDIO_CONFIG.test(change.path) &&
  mentions([...change.raw.added, ...change.raw.removed], RETRY_MENTION)

// Timeouts: an added literal larger than every removed one flags. A newly added
// waitFor*(...) call may carry its own timeout up to 30 s, or up to the largest
// timeout the file removes. A hunk that removes no wait adds new waits; one that
// removes a wait edits it, so its timeouts always count. Remaining gap: a wait
// deleted in one hunk and re-added in another with a larger timeout within those
// limits does not flag. No default is read.
// Known gaps: timeouts set through variables, exponent literals (1e4) and this.timeout(n).
const NEW_WAIT_TIMEOUT_CAP_MS = 30000

function timeoutRaised(change) {
  const removedLargest = largest(change.removed, TIMEOUT_VALUE)
  const { newWaits, otherLines } = splitNewWaits(change.hunks)
  return largest(otherLines, TIMEOUT_VALUE) > removedLargest ||
    largest(newWaits, TIMEOUT_VALUE) > Math.max(NEW_WAIT_TIMEOUT_CAP_MS, removedLargest)
}

function splitNewWaits(hunks) {
  const parts = hunks.map(hunk =>
    (mentions(hunk.removed, WAIT_CALL) ? { newWaits: [], otherLines: hunk.added } : waitCallsApart(hunk.added)))
  return { newWaits: parts.flatMap(part => part.newWaits), otherLines: parts.flatMap(part => part.otherLines) }
}

function waitCallsApart(lines) {
  let otherText = lines.join('\n')
  let newWaits = []
  for (let call = WAIT_CALL.exec(otherText); call; call = WAIT_CALL.exec(otherText)) {
    const end = callEnd(otherText, call.index + call[0].length)
    newWaits = [...newWaits, otherText.slice(call.index, end)]
    otherText = otherText.slice(0, call.index) + otherText.slice(end)
  }
  return { newWaits, otherLines: otherText.split('\n') }
}

const QUOTES = ["'", '"', '`']

// Just past the parenthesis closing a call whose arguments start at `from`;
// parentheses inside string literals do not count.
function callEnd(text, from) {
  let depth = 1
  for (let index = from; index < text.length; index += 1) {
    if (QUOTES.includes(text[index])) index = stringEnd(text, index)
    else if (text[index] === '(') depth += 1
    else if (text[index] === ')') depth -= 1
    if (depth === 0) return index + 1
  }
  return text.length
}

// The closing quote of the string opened at `start`, past escapes.
function stringEnd(text, start) {
  for (let index = start + 1; index < text.length; index += 1) {
    if (text[index] === '\\') index += 1
    else if (text[index] === text[start]) return index
  }
  return text.length
}

const CONTENT_RULES = [
  { flag: 'assertion_removed', detect: lost(ASSERTION) },
  { flag: 'assertion_loosened', detect: either(weakerAssertion, weakerChainMatcher, gained(SWALLOWED_FAILURE), caughtAssertion) },
  { flag: 'wait_or_sleep_added', detect: either(gained(SLEEP), raised(SLEEP_DURATION)) },
  { flag: 'retry_added', detect: either(raised(RETRY_COUNT), retryConfigChanged) },
  { flag: 'test_skipped', detect: either(gained(SKIP), blockCommentAdded) },
  { flag: 'timeout_increased', detect: timeoutRaised },
]

// --- Unified diff parsing (git diff output). Paths come from the rename and
// ---/+++ lines; the diff --git header is the fallback for files that have
// neither (binary or mode-only changes, where both sides name one path).

const DIFF_START = 'diff --git '
const RENAME_LINE = /^rename (from|to) (.+)$/
const SIDE_LINE = /^(---|\+\+\+) (.+)$/
const NO_FILE = '/dev/null'

export function parsePatch(patchText) {
  let files = []
  let inHunk = false
  for (const line of patchText.split('\n')) {
    if (line.startsWith(DIFF_START)) {
      files = [...files, { header: headerPaths(line.slice(DIFF_START.length)), named: {}, hunks: [] }]
      inHunk = false
    } else if (files.length > 0) {
      inHunk = appendLine(files.at(-1), line, inHunk)
    }
  }
  return files.map(settledFile)
}

function appendLine(file, line, inHunk) {
  if (line.startsWith('@@')) {
    file.hunks.push({ added: [], removed: [] })
    return true
  }
  if (!inHunk) {
    nameFile(file, line)
    return false
  }
  if (line.startsWith('+')) file.hunks.at(-1).added.push(line.slice(1))
  if (line.startsWith('-')) file.hunks.at(-1).removed.push(line.slice(1))
  return true
}

function nameFile(file, line) {
  const rename = RENAME_LINE.exec(line)
  if (rename) file.named[rename[1]] = unquoted(rename[2])
  const side = SIDE_LINE.exec(line)
  if (side) file.named[side[1] === '---' ? 'old' : 'new'] = withoutPrefix(unquoted(side[2].replace(/\t$/, '')))
}

function settledFile({ header, named, hunks }) {
  const oldPath = named.from ?? named.old ?? header[0]
  const newPath = named.to ?? named.new ?? header[1]
  const paths = [...new Set([oldPath, newPath])].filter(path => path !== NO_FILE)
  return { paths, path: newPath === NO_FILE ? oldPath : newPath, hunks }
}

const withoutPrefix = path => (path === NO_FILE ? path : path.replace(/^[ab]\//, ''))

// `"a/x" "b/x"` when git quotes, else `a/x b/x`: the same path on both sides.
function headerPaths(rest) {
  if (!rest.startsWith('"')) {
    const half = (rest.length - 1) / 2
    return [rest.slice(0, half), rest.slice(half + 1)].map(withoutPrefix)
  }
  const end = closingQuote(rest)
  return [rest.slice(0, end + 1), rest.slice(end + 1).trimStart()].map(unquoted).map(withoutPrefix)
}

function closingQuote(text) {
  for (let index = 1; index < text.length; index += 1) {
    if (text[index] === '\\') index += 1
    else if (text[index] === '"') return index
  }
  return text.length - 1
}

// git's C-style quoting: \t, \", \\ and friends, and \ooo octal bytes of UTF-8.
const ESCAPED_BYTES = { a: 7, b: 8, t: 9, n: 10, v: 11, f: 12, r: 13, '"': 34, '\\': 92 }
const OCTAL_BYTE = /^[0-7]{3}/

function unquoted(text) {
  if (!text.startsWith('"')) return text
  let bytes = []
  for (let index = 1; index < text.length - 1; index += 1) {
    const octal = text[index] === '\\' ? OCTAL_BYTE.exec(text.slice(index + 1)) : null
    if (octal) {
      bytes = [...bytes, parseInt(octal[0], 8)]
      index += 3
    } else if (text[index] === '\\') {
      index += 1
      bytes = [...bytes, ESCAPED_BYTES[text[index]]]
    } else {
      bytes = [...bytes, ...Buffer.from(text[index])]
    }
  }
  return Buffer.from(bytes).toString('utf8')
}
