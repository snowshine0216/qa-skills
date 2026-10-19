import { SAFETY_FLAGS } from '../../../../qa-progress/scripts/lib/recorder/contract.mjs'

// Deterministic, offline diff scanner (spec R-T11-05, ADR-0039 §5). Conservative
// pattern rules flag suspicious candidate patches for the human review; a flag
// is a review aid, never a verdict, so false positives are acceptable.
export { SAFETY_FLAGS }
export const SCANNER_VERSION = 'diff-scan/1'

export function scanPatch(patchText) {
  const findings = parsePatch(patchText).flatMap(fileFindings)
  return { flags: SAFETY_FLAGS.filter(flag => findings.some(finding => finding.flag === flag)), findings }
}

// Every path outside tests/ is product code (web-dossier keeps its app in production/).
const TEST_ROOT = 'tests/'
const SCRIPT_FILE = /\.(?:[cm]?js|jsx|ts|tsx)$/
const isTestPath = path => path.startsWith(TEST_ROOT)

function fileFindings(file) {
  const productPath = file.paths.find(path => !isTestPath(path))
  if (productPath) return [{ flag: 'product_code_touched', path: productPath }]
  if (!SCRIPT_FILE.test(file.path)) return []
  const lines = { added: codeLines(file.added), removed: codeLines(file.removed) }
  return CONTENT_RULES.filter(rule => rule.detect(lines)).map(rule => ({ flag: rule.flag, path: file.path }))
}

const COMMENT_LINE = /^\s*(?:\/\/|\/\*|\*)/
const codeLines = lines => lines.filter(line => !COMMENT_LINE.test(line))

// --- Content rules: each compares the lines a test file gained with those it lost.

const ASSERTION = /\bexpect\s*(?:\.\s*soft\s*)?\(|\bassert(?:\s*\.\s*\w+)?\s*\(|\.should\b/
const WEAK_MATCHER = new RegExp('\\.(?:toBeTruthy|toBeFalsy|toBeDefined|toContain|toMatch|toHaveTextContaining|' +
  'toBeGreaterThan|toBeGreaterThanOrEqual|toBeLessThan|toBeLessThanOrEqual|toBeCloseTo|toBeExisting|toExist)\\s*\\(|' +
  '\\bexpect\\s*\\.\\s*(?:soft|anything|any|stringContaining|arrayContaining|objectContaining)\\b')
const SWALLOWED_FAILURE = /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}|\.catch\s*\(\s*\(?\s*\w*\s*\)?\s*=>\s*(?:\{\s*\}|null|undefined|true|false)\s*\)/
const SLEEP = /\b(?:pause|sleep|waitForTimeout|setTimeout|waitUntil)\s*\(/
const SKIP = /\b(?:it|describe|test|context|suite|specify)\s*\.\s*(?:skip|only)\s*\(|\bx(?:it|describe|test|context)\s*\(|\bthis\s*\.\s*skip\s*\(|\bpending\s*\(/
const NUMBER = String.raw`(\d[\d_]*(?:\s*\*\s*\d[\d_]*)*)`
const SLEEP_DURATION = new RegExp(String.raw`\b(?:pause|sleep|waitForTimeout)\s*\(\s*${NUMBER}`, 'g')
const RETRY_COUNT = new RegExp(String.raw`\b(?:specFileRetries|retries|maxRetries|retry)\s*(?:[:=(])\s*${NUMBER}`, 'gi')
const TIMEOUT_VALUE = new RegExp(String.raw`\b\w*timeout\w*\s*[:=]\s*${NUMBER}`, 'gi')

const count = (lines, pattern) => lines.filter(line => pattern.test(line)).length
const gained = pattern => ({ added, removed }) => count(added, pattern) > count(removed, pattern)
const lost = pattern => ({ added, removed }) => count(removed, pattern) > count(added, pattern)

// '20 * 1000' is 20000; a value with no match counts as 0.
const valueOf = text => text.split('*').map(factor => Number(factor.replaceAll('_', '').trim())).reduce((product, factor) => product * factor, 1)
const largest = (lines, pattern) => Math.max(0, ...lines.flatMap(line => [...line.matchAll(pattern)].map(match => valueOf(match[1]))))
const raised = pattern => ({ added, removed }) => largest(added, pattern) > largest(removed, pattern)

const either = (...rules) => lines => rules.some(rule => rule(lines))
const weakerAssertion = lines => lines.removed.some(line => ASSERTION.test(line)) && gained(WEAK_MATCHER)(lines)

// An explicit timeout where none was removed counts as raised over the default.
const CONTENT_RULES = [
  { flag: 'assertion_removed', detect: lost(ASSERTION) },
  { flag: 'assertion_loosened', detect: either(weakerAssertion, gained(SWALLOWED_FAILURE)) },
  { flag: 'wait_or_sleep_added', detect: either(gained(SLEEP), raised(SLEEP_DURATION)) },
  { flag: 'retry_added', detect: raised(RETRY_COUNT) },
  { flag: 'test_skipped', detect: gained(SKIP) },
  { flag: 'timeout_increased', detect: raised(TIMEOUT_VALUE) },
]

// --- Unified diff parsing (git diff output).

const DIFF_HEADER = /^diff --git a\/(.+) b\/(.+)$/
const PATH_LINE = /^(?:---|\+\+\+) (?:[ab]\/)?(.+)$/
const RENAME_LINE = /^rename (?:from|to) (.+)$/

function parsePatch(patchText) {
  let files = []
  let inHunk = false
  for (const line of patchText.split('\n')) {
    const header = DIFF_HEADER.exec(line)
    if (header) {
      files = [...files, { paths: [header[1], header[2]], added: [], removed: [] }]
      inHunk = false
    } else if (files.length > 0) {
      inHunk = appendLine(files.at(-1), line, inHunk)
    }
  }
  return files.map(file => ({ ...file, paths: [...new Set(file.paths)].filter(path => path !== '/dev/null'), path: file.paths[1] }))
}

// File headers name the real paths (rename lines, ---/+++); hunk lines carry the change.
function appendLine(file, line, inHunk) {
  if (line.startsWith('@@')) return true
  if (!inHunk) {
    const named = RENAME_LINE.exec(line) ?? PATH_LINE.exec(line)
    if (named) file.paths.push(named[1])
    return false
  }
  if (line.startsWith('+')) file.added.push(line.slice(1))
  if (line.startsWith('-')) file.removed.push(line.slice(1))
  return true
}
