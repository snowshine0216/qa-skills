// The automation-review Grok bot instructions (SPEC-scheduler "F2", ADR 0054 amendment): the bot is a
// trigger, not an orchestrator. It holds one hourly durable task per profile whose prompt runs exactly one
// command, reports the exit code and the last log line, renews before the 7-day expiry, and never runs
// the agent CLI itself.
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SKILL = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const TEXT = readFileSync(join(SKILL, 'scheduled', 'grok-bot.md'), 'utf8')
const PROFILES = readdirSync(join(SKILL, 'profiles')).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, ''))

describe('scheduled/grok-bot.md', () => {
  it.each(PROFILES)('names the exact hourly command for %s, run from the primary checkout', (profile) => {
    expect(TEXT).toContain(`bash skills/automation-review/scripts/scheduled.sh ${profile} --trigger grok-bot`)
    expect(TEXT).toMatch(/primary checkout/)
  })

  it('lists the four pipeline profiles and no retired afternoon or grid task', () => {
    expect(PROFILES.toSorted()).toEqual(['customapp', 'libraryhome', 'reporteditor', 'subscription'])
    expect(TEXT).not.toContain('scheduled.sh afternoon')
    expect(TEXT).not.toContain('scheduled.sh grid')
  })

  it('names the sessions scheduled.sh runs, D included (SPEC-actions F5), and its 90 min', () => {
    expect(TEXT).toMatch(/sessions A, B, C and D/)
    expect(TEXT).toMatch(/D up to 60 min per fix plus its scheduler-run chain up to 90 min/)
  })

  it('creates one durable recurring task per profile with scheduler_create, interval 1h', () => {
    expect(TEXT).toContain('scheduler_create')
    expect(TEXT).toMatch(/interval:\s*"1h"/)
    expect(TEXT).toMatch(/durable:\s*true/)
    expect(TEXT).toMatch(/recurring:\s*true/)
    expect(TEXT).toMatch(/one task per profile/i)
  })

  it('reports the exit code and the last schedule-log line, and nothing else', () => {
    expect(TEXT).toMatch(/exit code/)
    expect(TEXT).toMatch(/last schedule-log line/)
  })

  it('renews through scheduler_list when the expiry is less than 48 h away (7-day expiry)', () => {
    expect(TEXT).toContain('scheduler_list')
    expect(TEXT).toMatch(/48 h/)
    expect(TEXT).toMatch(/7 days/)
  })

  it('runs the command in the background and waits for it (the foreground shell timeout is 120 s; a chain runs for hours)', () => {
    expect(TEXT).toMatch(/block_until_ms:\s*0/)
    expect(TEXT).toContain('get_command_or_subagent_output')
    expect(TEXT).toMatch(/timeout_secs/)
    expect(TEXT).toMatch(/never kill/i)
  })

  it('says the session PATH must carry node (nvm) and playwright-cli', () => {
    expect(TEXT).toMatch(/PATH/)
    expect(TEXT).toMatch(/nvm/)
    expect(TEXT).toContain('playwright-cli')
  })

  it('limits the tools to that one Bash rule and the scheduler tools; never runs claude itself, never --force', () => {
    expect(TEXT).toContain('Bash(bash skills/automation-review/scripts/scheduled.sh:*)')
    expect(TEXT).toMatch(/scheduler_\*/)
    expect(TEXT).toMatch(/[Nn]ever run `claude`/)
    expect(TEXT).not.toMatch(/scheduled\.sh \S+ --trigger grok-bot --force|--force --trigger/)
    expect(TEXT).not.toMatch(/LaunchAgent|launchd/)
  })
})
