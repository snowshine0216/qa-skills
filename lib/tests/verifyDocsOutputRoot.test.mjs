// Fail the build if a doc in the defect-verify chain sends run output anywhere but the main
// checkout's output/defect-verify/ (or output/strategy-test/ for a standalone issue confirmation).
// The production-writer gate (noWorktreeLocalOutputRoot.test.mjs) covers code; this covers the
// instructions an agent follows, which is where ~/Work/qa-runs and output/rtt-verify lived (the defect-verify output and rename spec).
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const RECEIPT_TOPIC = 'skills/strategy-test/interaction-skills/defect-verify-receipt.md'
const ISSUE_CONFIRMATION = 'skills/strategy-test/workflows/issue-confirmation.md'

export const VERIFY_CHAIN_DOCS = Object.freeze([
  'skills/defect-verify/SKILL.md',
  'skills/strategy-test/SKILL.md',
  ISSUE_CONFIRMATION,
  'skills/strategy-test/interaction-skills/screenshots.md',
  RECEIPT_TOPIC,
  'bots/jira-bot.md',
  'bots/qa-test-bot.md',
])

export const FORBIDDEN = Object.freeze([
  { re: /~\/Work\/qa-runs/, why: 'outside the repo' },
  { re: /\$HOME\/Work\/qa-runs/, why: 'outside the repo' },
  { re: /output\/rtt-verify\b/, why: 'old folder name; use output/defect-verify' },
  { re: /output\/ready-defects\b/, why: 'old skill name' },
  { re: /\bready-defects\b/, why: 'old skill name' },
])

export const offences = (path, text) =>
  text.split('\n').flatMap((line, i) =>
    FORBIDDEN.filter(({ re }) => re.test(line)).map(({ why }) => `${path}:${i + 1}: ${why} — ${line.trim()}`))

const read = (path) => readFileSync(join(REPO_ROOT, path), 'utf8')

describe('defect-verify doc output-root gate', () => {
  it('every doc in the verify chain exists', () => {
    expect(VERIFY_CHAIN_DOCS.filter((p) => !existsSync(join(REPO_ROOT, p)))).toEqual([])
  })

  it('no doc in the verify chain names ~/Work/qa-runs, output/rtt-verify or ready-defects', () => {
    const found = VERIFY_CHAIN_DOCS.filter((p) => existsSync(join(REPO_ROOT, p))).flatMap((p) => offences(p, read(p)))
    expect(found).toEqual([])
  })

  it('the old receipt topic is gone and the new one names the main-root run folder', () => {
    expect(existsSync(join(REPO_ROOT, 'skills/strategy-test/interaction-skills/rtt-verify-receipt.md'))).toBe(false)
    expect(read(RECEIPT_TOPIC)).toContain('output/defect-verify/')
  })

  it('issue confirmation run on its own writes to output/strategy-test/<KEY>/', () => {
    expect(read(ISSUE_CONFIRMATION)).toContain('output/strategy-test/<KEY>/')
  })

  it('detects a re-introduced forbidden path (the gate is live)', () => {
    expect(offences('x.md', 'put artifacts under ~/Work/qa-runs/<ticket>/')).toHaveLength(1)
    expect(offences('x.md', 'write output/rtt-verify/<KEY>/')).toHaveLength(1)
    expect(offences('x.md', 'write output/defect-verify/<KEY>/')).toEqual([])
  })
})
