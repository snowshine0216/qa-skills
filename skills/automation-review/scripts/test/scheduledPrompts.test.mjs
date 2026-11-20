// The scheduled session prompts (T24). Pilot 2026-11-19: session B appended an echo of the exit code to its
// first run.sh call, the narrow --allowedTools rule denied the compound command, and the session stopped.
// Both prompts must tell the orchestrator to run each command exactly as written, nothing appended.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const PROMPTS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'scheduled', 'prompts')
const prompt = (name) => readFileSync(join(PROMPTS, name), 'utf8')

describe('scheduled session prompts', () => {
  it.each(['session-a.md', 'session-b.md', 'session-c.md', 'session-d.md'])('%s: every command runs exactly as written, as one plain command', (name) => {
    const text = prompt(name)
    expect(text).toContain('## Commands')
    expect(text).toContain('exactly as written')
    expect(text).toContain('nothing appended or prepended')
    expect(text).toContain('pipes, redirections')
    expect(text).toContain('the tool result already shows the exit code')
  })

  it.each(['session-a.md', 'session-b.md', 'session-c.md', 'session-d.md'])('%s: names the scheduler as it is since F2 (the launcher, not a LaunchAgent)', (name) => {
    const text = prompt(name)
    expect(text).not.toMatch(/LaunchAgent|launchd/)
    expect(text).toContain('skills/automation-review/scripts/scheduled.sh')
  })

  // SPEC-actions F4: session C writes the ticket text, then runs the deterministic verb; never Jira itself.
  describe('session-c.md (the approved tickets)', () => {
    const text = prompt('session-c.md')

    it('names the session, the ready cases placeholder and the exact verb', () => {
      expect(text).toContain('(session C, the approved tickets)')
      expect(text).toContain('{{READY}}')
      expect(text).toContain('{{PROFILE}}')
      expect(text).toContain('{{DATA_ROOT}}')
      expect(text).toContain('`run.sh file`')
    })

    it('the ticket file: exactly the seven fields, the content rules', () => {
      for (const field of ['summary', 'description', 'steps', 'expected', 'actual', 'environment', 'comment']) expect(text).toContain(`\`${field}\``)
      expect(text).toMatch(/no placeholder/i)
      expect(text).toMatch(/no password/i)
    })

    it('reads the jira packet, REPRO.md and the screenshots; never hand/secrets or cases/*.json', () => {
      expect(text).toContain('jira packet')
      expect(text).toContain('REPRO.md')
      expect(text).toContain('screenshots')
      expect(text).toContain('hand/secrets/')
      expect(text).toContain('cases/*.json')
    })

    it('never calls jira-cli itself, never prints secrets, a failed case does not stop the others', () => {
      expect(text).toMatch(/never call Jira, jira-cli/i)
      expect(text).toMatch(/never print a password/i)
      expect(text).toMatch(/go on with the next case/i)
    })

    it('ends with one result line', () => {
      expect(text).toContain('SCHEDULED-RESULT: filed=<n> linked=<n> failed=<n>')
      expect(text).toContain('SCHEDULED-STOP:')
    })
  })

  // SPEC-actions F5 / ADR 0055: session D runs one approved fix through qa-wdio-fix-jobs approved-draft verbs;
  // the scripts hold the limits, the prompt names them and never asks for git, gh or a Jenkins trigger.
  describe('session-d.md (one approved script fix)', () => {
    const text = prompt('session-d.md')

    it('names the session, the case placeholders and each approved-draft verb with the mode flag', () => {
      expect(text).toContain('(session D, one approved script fix)')
      for (const key of ['PROFILE', 'DATA_ROOT', 'CASE_ID', 'RUN_DIR', 'FIX_DIR', 'PLAN', 'WORKTREE', 'BRANCH', 'BASE', 'WEB_DOSSIER', 'CI', 'JOB', 'APPROVED_AT']) expect(text).toContain(`{{${key}}}`)
      for (const verb of ['worktree', 'validate', 'candidate', 'local-run', 'publish']) expect(text).toContain(`run.sh ${verb} --mode approved-draft`)
      expect(text).toContain('run.sh fix-record')
    })

    it('locator and interaction-step changes only; assertion and flagged changes are proposals', () => {
      expect(text).toMatch(/locator and interaction-step changes only/i)
      for (const flag of ['wait_or_sleep_added', 'timeout_increased', 'retry_added', 'test_skipped', 'product_code_touched']) expect(text).toContain(flag)
      expect(text).toContain('`proposals`')
      expect(text).toMatch(/never add an `assertion_changes` entry/i)
    })

    it('records every ending: draft-pr, proposal-only or failed', () => {
      expect(text).toContain('--status proposal-only')
      expect(text).toContain('--status failed')
      expect(text).toContain('--pr <PR URL>')
    })

    it('never git, gh, a Jenkins trigger, a merge or a ready-for-review; never another case', () => {
      expect(text).toMatch(/never run git, gh/i)
      expect(text).toMatch(/never merge/i)
      expect(text).toMatch(/ready for review/i)
      expect(text).toMatch(/one case/i)
    })

    it('ends with one result line', () => {
      expect(text).toContain('SCHEDULED-RESULT: fix=<draft-pr|proposal-only|failed>')
      expect(text).toContain('SCHEDULED-STOP:')
    })
  })
})
