// Static boundary scan (Task 5, Increment 1 of run-dir-sharding): every production
// .mjs file under skills/qa-browser-test/scripts/lib/, plus scripts/run.sh, is scanned
// for literal legacy-artifact-name references — `test_progress.md`,
// `objects_to_create.json`, root `review_result.md` — used as an actual path directive
// (a direct `join()` argument, a template interpolation immediately after a path
// separator, a bare quoted/backtick literal, or the value of a JSON manifest field).
// A match classified as a path directive must live in one of the three allowlists
// below (compared verbatim against the plan); every other match is a violation.
//
// Purely descriptive mentions — a `//`/`/** */` comment, or a human-readable label like
// "## Test Plan (test_progress.md)" that merely names the artifact without directing a
// caller to read/write it — are not path directives and are never flagged, in any file.
// See plan-shared-context.md Global Constraints: "Legacy monoliths remain readable. Any
// workflow that would mutate a legacy artifact must require explicit migration."
//
// The allowlisted migrator files (Tasks 9/18) do not exist yet in Increment 1 — the
// directory walk below simply never encounters them, so their absence is tolerated
// without any special-casing.

import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const LIB_ROOT = resolve(HERE, '..', '..', 'lib')
const RUN_SH_PATH = resolve(HERE, '..', '..', 'run.sh')

const LEGACY_NAMES = ['test_progress.md', 'objects_to_create.json', 'review_result.md']

// Exact sets from the plan (.superpowers/sdd/task-5-brief.md Step 1), plus
// progress-tracking/progressStore.mjs (Task 12): the canonical progress
// store/checkout repository owns the activation flip — it must DETECT a legacy
// test_progress.md to refuse mutating it (PROGRESS_MIGRATION_REQUIRED /
// PROGRESS_V1_MONOLITH), which requires the literal legacy filename. It is
// repository code in exactly the sense this allowlist sanctions.
const ALLOWLIST = new Set([
  'progress-tracking/progressRepository.mjs',
  'progress-tracking/progressStore.mjs',
  'object-provisioning/objectsRepository.mjs',
  'run-artifacts/migrateRunArtifacts.mjs',
  'run-artifacts/migrateObjectsArtifact.mjs',
  'run-artifacts/migrateProgressArtifact.mjs',
])

const TRANSITIONAL_OUTPUT_ALLOWLIST = new Set([
  'test-plan/testPlanBuilder.mjs',
])

// Each TRANSITIONAL_OUTPUT_ALLOWLIST file is permitted path directives naming ONLY its
// own output target (Task 8 removed the depClassifierBuilder.mjs entry — it now stages
// to classifier-output.json, never the legacy root path; Task 13 removes this last entry).
const TRANSITIONAL_OUTPUT_TARGET = {
  'test-plan/testPlanBuilder.mjs': 'test_progress.md',
}

const TRANSITIONAL_REVIEW_ALLOWLIST = new Set([
  'pipeline/runStage.mjs',
])

// Pure: recursively list every .mjs file under `dir`, path-relative to `dir` with '/'
// separators (stable across platforms — this repo's dev machines are POSIX, but the
// relative path is also used as a plain Set/object key, so normalize regardless).
function listMjsFilesRelative(dir, base = dir) {
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...listMjsFilesRelative(full, base))
    else if (entry.isFile() && entry.name.endsWith('.mjs')) out.push(full.slice(base.length + 1).split('\\').join('/'))
  }
  return out
}

// Pure: true when `index` in `text` falls inside a `//` or `/** ... */`-style comment
// line — i.e. the text from the start of that physical line up to `index`, trimmed,
// begins with a comment marker. Comments never construct a path, send a prompt
// instruction, or populate a manifest field, so they are inert for this scan.
function isLineComment(text, index) {
  const lineStart = text.lastIndexOf('\n', index) + 1
  const trimmed = text.slice(lineStart, index).trimStart()
  return trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/**')
}

// Pure: does the literal occurrence of `name` at `index` look like an actual path
// directive — a `join()` argument, `${dir}/NAME` template interpolation, or a bare
// quoted/backtick literal — as opposed to descriptive prose or a heading label?
// A backtick delimiter inside a JS template literal is written escaped (`` \` ``); an
// escaped closing backtick counts the same as a bare one for adjacency purposes.
function isPathDirective(text, index, name) {
  if (isLineComment(text, index)) return false
  const before = text[index - 1]
  if (before === '/') return true
  const afterRaw = text[index + name.length]
  const after = (afterRaw === '\\' && text[index + name.length + 1] === '`') ? '`' : afterRaw
  const QUOTE_CHARS = new Set(["'", '"', '`'])
  return QUOTE_CHARS.has(before) && before === after
}

// Pure: every literal occurrence of `name` in `text`, each tagged with its 1-based
// line number and whether it reads as a path directive.
function findMatches(text, name) {
  const matches = []
  let idx = text.indexOf(name)
  while (idx !== -1) {
    const line = text.slice(0, idx).split('\n').length
    matches.push({ line, name, pathDirective: isPathDirective(text, idx, name) })
    idx = text.indexOf(name, idx + name.length)
  }
  return matches
}

// Pure: classify one path-directive match for `relPath` against the three allowlists.
function classify(relPath, name) {
  if (ALLOWLIST.has(relPath)) return 'allowed'
  if (TRANSITIONAL_OUTPUT_ALLOWLIST.has(relPath)) {
    return TRANSITIONAL_OUTPUT_TARGET[relPath] === name ? 'allowed' : 'violation'
  }
  if (TRANSITIONAL_REVIEW_ALLOWLIST.has(relPath)) {
    return name === 'review_result.md' ? 'allowed' : 'violation'
  }
  return 'violation'
}

// Pure: every unclassified (violation) path-directive finding in one file's text.
function scanFileText(relPath, text) {
  const findings = []
  for (const name of LEGACY_NAMES) {
    for (const match of findMatches(text, name)) {
      if (!match.pathDirective) continue
      if (classify(relPath, name) === 'violation') findings.push({ file: relPath, line: match.line, name })
    }
  }
  return findings
}

// I/O: scan every production .mjs file under LIB_ROOT plus run.sh, returning every
// unclassified path-directive finding, most-file-first for a stable, readable report.
function scanProductionFiles() {
  const findings = []
  for (const rel of listMjsFilesRelative(LIB_ROOT)) {
    findings.push(...scanFileText(rel, readFileSync(join(LIB_ROOT, rel), 'utf8')))
  }
  findings.push(...scanFileText('run.sh', readFileSync(RUN_SH_PATH, 'utf8')))
  return findings
}

function formatReport(findings) {
  return findings
    .map((f) => `  ${f.file}:${f.line} — literal "${f.name}" is not in any allowlist for this file`)
    .join('\n')
}

describe('repository boundary — legacy artifact paths', () => {
  it('has no unallowlisted literal test_progress.md / objects_to_create.json / root review_result.md path directive in production code', () => {
    const findings = scanProductionFiles()
    expect(findings, `${findings.length} unallowlisted legacy-path reference(s):\n${formatReport(findings)}`).toEqual([])
  })
})
