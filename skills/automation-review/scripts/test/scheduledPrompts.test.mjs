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
  it.each(['session-a.md', 'session-b.md', 'session-c.md'])('%s: every command runs exactly as written, as one plain command', (name) => {
    const text = prompt(name)
    expect(text).toContain('## Commands')
    expect(text).toContain('exactly as written')
    expect(text).toContain('nothing appended or prepended')
    expect(text).toContain('pipes, redirections')
    expect(text).toContain('the tool result already shows the exit code')
  })

  it.each(['session-a.md', 'session-b.md', 'session-c.md'])('%s: names the scheduler as it is since F2 (the launcher, not a LaunchAgent)', (name) => {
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
})
