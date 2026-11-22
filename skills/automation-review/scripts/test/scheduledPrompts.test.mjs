// The scheduled session prompts (T24). Pilot 2026-11-19: session B appended an echo of the exit code to its
// first run.sh call, the narrow --allowedTools rule denied the compound command, and the session stopped.
// Both prompts must tell the orchestrator to run each command exactly as written, nothing appended.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readScheduledFixTemplate } from '../lib/fix/promptIo.mjs'

const PROMPTS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'scheduled', 'prompts')
// Session D's frame takes the fix rules shared with the interactive `run.sh fix` (prompts/fix-rules.md) at
// {{FIX_RULES}}: the prompt the scheduler sends is the composed one.
const SESSION_D = await readScheduledFixTemplate()
const prompt = (name) => (name === 'session-d.md' ? SESSION_D : readFileSync(join(PROMPTS, name), 'utf8'))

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

  // SPEC-hand-check "Clarified (2026-11-22): batches, not a cap": hand-resume prints the next batch's manifest.
  describe('session-b.md (the hand check, in batches)', () => {
    const text = prompt('session-b.md')

    it('keeps dispatching each printed manifest and running its RESUME: until the state is re-rendered', () => {
      expect(text).toContain('hand/manifest-batch-<n>.json')
      expect(text).toContain('until the JSON line shows `"state":"re-rendered"`')
      expect(text).toMatch(/A new `SPAWN_MANIFEST:`[^\n]*is not a stop/)
    })

    it('--finalize closes only the current batch: no check is deferred', () => {
      expect(text).not.toContain('Deferred (finalized)')
      expect(text).toContain('closes only the current batch')
    })

    it('a timeout keeps the recorded batches: the run stays awaiting-hand', () => {
      expect(text).toContain('recorded batches stay recorded')
    })
  })

  // SPEC-actions F4: session C writes the ticket text, then runs the deterministic verb; never Jira itself.
  describe('session-c.md (the approved tickets)', () => {
    const text = prompt('session-c.md')

    it('names the session and the ready cases; the scheduler, not the agent, runs run.sh file', () => {
      expect(text).toContain('(session C, the approved tickets)')
      expect(text).toContain('{{READY}}')
      expect(text).toContain('{{PROFILE}}')
      expect(text).toContain('{{DATA_ROOT}}')
      expect(text).toMatch(/the scheduler itself runs the deterministic verb\s+`run\.sh file`/)
      expect(text).toMatch(/no\s+shell and no command to run/)
    })

    it('the ticket file: exactly the seven fields, the content rules', () => {
      for (const field of ['summary', 'description', 'steps', 'expected', 'actual', 'environment', 'comment']) expect(text).toContain(`\`${field}\``)
      expect(text).toMatch(/no placeholder/i)
      expect(text).toMatch(/no password/i)
      // Checkpoint F M5: run.sh file refuses foreign links and mentions, so the agent is told the rule.
      expect(text).toMatch(/no link except to the case's Library,\s+Jenkins or Jira hosts/i)
      expect(text).toMatch(/no mention of a person or account/i)
    })

    it('reads the jira packet, REPRO.md and the screenshots; never hand/secrets or cases/*.json', () => {
      expect(text).toContain('jira packet')
      expect(text).toContain('REPRO.md')
      expect(text).toContain('screenshots')
      expect(text).toContain('hand/secrets/')
      expect(text).toContain('cases/*.json')
    })

    it('never calls jira-cli itself, never prints secrets, a failed case does not stop the others', () => {
      expect(text).toMatch(/call Jira, jira-cli/i)
      expect(text).toMatch(/never print a password/i)
      expect(text).toMatch(/go on with the next case/i)
    })

    it('ends with one result line', () => {
      expect(text).toContain('SCHEDULED-RESULT: tickets-written=<n> skipped=<n>')
      expect(text).toContain('SCHEDULED-STOP:')
    })
  })

  // SPEC-actions F5 / ADR 0055: session D runs one approved fix through qa-wdio-fix-jobs approved-draft verbs;
  // the scripts hold the limits, the prompt names them and never asks for git, gh or a Jenkins trigger.
  describe('session-d.md (one approved script fix)', () => {
    const text = prompt('session-d.md')

    it('names the session and the case\'s files; the agent runs no command, the scheduler runs the verbs', () => {
      expect(text).toContain('(session D, one approved script fix)')
      for (const key of ['PROFILE', 'DATA_ROOT', 'CASE_ID', 'RUN_DIR', 'FIX_DIR', 'PLAN', 'WORKTREE', 'BRANCH', 'JOB', 'APPROVED_AT', 'PUBLIC_CASE', 'CONSOLE', 'FIX_PACKET']) expect(text).toContain(`{{${key}}}`)
      expect(text).toMatch(/no\s+shell and no command to run/)
      expect(text).toMatch(/the scheduler runs\s+the deterministic verbs itself/)
      expect(text).not.toMatch(/bash skills\//)
    })

    it('locator and interaction-step changes only; assertion and flagged changes are proposals', () => {
      expect(text).toMatch(/locator and interaction-step changes only/i)
      for (const flag of ['wait_or_sleep_added', 'timeout_increased', 'retry_added', 'test_skipped', 'product_code_touched']) expect(text).toContain(flag)
      expect(text).toContain('`proposals`')
      expect(text).toMatch(/never add an `assertion_changes` entry/i)
    })

    it('never git, gh, Jenkins, npm, a merge or a ready-for-review; one case only', () => {
      expect(text).toMatch(/never run git, gh, curl, Jenkins, npm/i)
      expect(text).toMatch(/never merge/i)
      expect(text).toMatch(/ready for review/i)
      expect(text).toMatch(/this one case only/i)
    })

    it('ends with one result line', () => {
      expect(text).toContain('SCHEDULED-RESULT: fix=<planned|proposals-only>')
      expect(text).toContain('SCHEDULED-STOP:')
    })
  })
})
