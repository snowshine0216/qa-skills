// #478 — drafted checks cited a response-time budget standard-qa-checklist.md does not contain.
//
// BCIN-8194 executors hit checks whose oracle read "...within the response-time budget
// documented in references/standard-qa-checklist.md". That file (55 lines) defines the
// required top-layer SECTIONS — Platform / Upgrade / UI Responsive / Pendo — and contains no
// numeric timing content at all: no seconds, no ms, no latency, no budget figure. The
// executor had nothing to assert against and fell back to a practical no-stall judgment.
//
// The phrasing was never a hardcoded string; it was drafted at runtime. So the fix is a
// CONSTRAINT the drafting contract states and this test enforces, in two directions:
//   1. the checklist really does carry no thresholds (if that changes, revisit the rule),
//   2. the contract that sends drafters to the checklist says what it is NOT a source of.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'

// Resolved from this file, not process.cwd() — the skill-local vitest runs with
// cwd at skills/qa-plan-orchestrator, so a repo-root-relative join doubled the
// path and every assertion below silently never ran.
const TEST_DIR = dirname(fileURLToPath(import.meta.url))
const REFERENCES = resolve(TEST_DIR, '../../..', 'references')
const CHECKLIST = join(REFERENCES, 'standard-qa-checklist.md')
const CONTRACT = join(REFERENCES, 'phase4b-contract.md')

describe('standard-qa-checklist.md carries no quantitative thresholds', () => {
  it('has no timing/latency/budget figure a check could cite as an oracle', () => {
    const body = readFileSync(CHECKLIST, 'utf8')
      // The scope disclaimer added under #478 necessarily NAMES the words it forbids.
      .split('<!-- #478-scope-disclaimer -->')[0]
    const offenders = body.match(/\b\d+\s*(ms|milliseconds?|seconds?|s)\b|response[- ]time budget/gi)
    expect(offenders, `unexpected threshold-like text: ${offenders?.join(', ')}`).toBeNull()
  })
})

describe('phase4b-contract.md bounds what the checklist may be cited FOR', () => {
  // Read inside each `it`, never at describe level: a describe-level read turns
  // an unreadable file into a collection error, which vitest reports as "0 test"
  // rather than as a failure — the whole describe's coverage disappears instead
  // of going red. That is how the doubled path above survived unnoticed.
  const contract = () => readFileSync(CONTRACT, 'utf8')

  it('tells drafters the checklist defines sections, not thresholds', () => {
    expect(contract()).toMatch(/standard-qa-checklist\.md[\s\S]{0,600}?(no|never)[\s\S]{0,200}?(threshold|budget|numeric)/i)
  })

  it('forbids citing it as the source of a number', () => {
    expect(contract().toLowerCase()).toContain('response-time budget')
  })
})
