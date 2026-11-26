// The pure parts of a scheduled session (T24, ADR 0054): its tools, its prompt, what it left the run
// at, and the schedule-log line it appends.
import { describe, expect, it } from 'vitest'
import { validateScheduleLine } from '../../../../../lib/qa-review/scheduleLog.mjs'
import { lineDestination, pickFields, renderPrompt, scheduleLine, sessionOutcome } from '../../lib/schedule/sessionPlan.mjs'
import { sessionDenyRules, sessionTools } from '../../lib/schedule/sessionTools.mjs'

const profile = { schedule: { tools: { review: ['Read', 'Edit(/{dataRoot}/output/automation-review/afternoon/*/judgment/**)'], hand: ['Agent(automation-review-hand)'], file: ['Read', 'Edit(/{dataRoot}/output/automation-review/afternoon/*/handoff/jira/**)'], fix: ['Read', 'Edit(/{dataRoot}/output/automation-review/fix-worktrees/afternoon/**)'] } } }

describe('sessionTools', () => {
  it('session A gets the review rules, B the hand rules, {dataRoot} expanded to an absolute-path rule', () => {
    expect(sessionTools(profile, 'A', '/Users/u/repo')).toEqual(['Read', 'Edit(//Users/u/repo/output/automation-review/afternoon/*/judgment/**)'])
    expect(sessionTools(profile, 'B', '/Users/u/repo')).toEqual(['Agent(automation-review-hand)'])
  })

  it('session C gets the file rules (SPEC-actions F4)', () => {
    expect(sessionTools(profile, 'C', '/Users/u/repo')).toEqual(['Read', 'Edit(//Users/u/repo/output/automation-review/afternoon/*/handoff/jira/**)'])
  })

  it('session D gets the fix rules with its own case\'s worktree, fix folder and run expanded (SPEC-actions F5)', () => {
    const fix = { schedule: { tools: { ...profile.schedule.tools, fix: ['Read(/{runDir}/**)', 'Edit(/{worktree}/tests/wdio/specs/**)', 'Edit(/{fixDir}/work/PR.md)'] } } }
    expect(sessionTools(fix, 'D', '/Users/u/repo', { runDir: '/Users/u/repo/output/automation-review/afternoon/2026-11-19', worktree: '/w/J-TC1', fixDir: '/f/x' }))
      .toEqual(['Read(//Users/u/repo/output/automation-review/afternoon/2026-11-19/**)', 'Edit(//w/J-TC1/tests/wdio/specs/**)', 'Edit(//f/x/work/PR.md)'])
  })

  it('sessions C and D carry deny rules in code (deny wins): secrets, .env, node_modules, .git, package files, wdio config, Bash', () => {
    const deny = sessionDenyRules('D', '/r')
    for (const rule of ['Bash', 'Read(//**/.env*)', 'Edit(//**/.env*)', 'Read(//r/output/automation-review/**/hand/secrets/**)', 'Read(//r/output/automation-review/fix-worktrees/**/node_modules/**)',
      'Edit(//r/output/automation-review/fix-worktrees/**/node_modules/**)', 'Edit(//**/.git)', 'Edit(//**/.git/**)', 'Edit(//**/package.json)', 'Edit(//**/package-lock.json)',
      'Read(//**/.npmrc)', 'Edit(//**/.npmrc)', 'Edit(//**/wdio*.conf.*)', 'Edit(//r/output/automation-review/fix-worktrees/**/tests/wdio/scripts/**)']) expect(deny).toContain(rule)
    expect(sessionDenyRules('C', '/r')).toEqual(deny)
  })

  // Checkpoint F R2: C and D never Read the password-bearing case files and qa-test markdown; A and B carry a base set.
  it('sessions C and D deny reading cases/** and handoff/qa-test/*.md under the data root', () => {
    for (const s of ['C', 'D']) {
      expect(sessionDenyRules(s, '/r')).toEqual(expect.arrayContaining([
        'Read(//r/output/automation-review/*/*/cases/**)', 'Read(//r/output/automation-review/*/*/handoff/qa-test/*.md)',
      ]))
    }
  })

  it('sessions A and B get the base deny set: .env, hand/secrets, .npmrc, ~/.config/gh, ~/.ssh (no Bash or cases deny)', () => {
    const base = ['Read(//**/.env*)', 'Edit(//**/.env*)', 'Read(//r/output/automation-review/**/hand/secrets/**)', 'Edit(//r/output/automation-review/**/hand/secrets/**)',
      'Read(//**/.npmrc)', 'Edit(//**/.npmrc)', 'Read(~/.config/gh/**)', 'Edit(~/.config/gh/**)', 'Read(~/.ssh/**)', 'Edit(~/.ssh/**)']
    for (const s of ['A', 'B']) {
      const deny = sessionDenyRules(s, '/r')
      expect(deny).toEqual(base)
      expect(deny.some((r) => r.startsWith('Bash') || r.includes('/cases/'))).toBe(false)
    }
    for (const s of ['C', 'D']) expect(sessionDenyRules(s, '/r')).toEqual(expect.arrayContaining(base))
  })

  it('a placeholder without a value for the session is an error, never the text "undefined" (R2)', () => {
    const bad = { schedule: { tools: { ...profile.schedule.tools, file: ['Read(/{runDir}/**)'] } } }
    expect(() => sessionTools(bad, 'C', '/r', { runDir: undefined })).toThrow(/schedule\.tools\.file.*\{runDir\}/)
    expect(() => sessionTools(bad, 'C', '/r', { runDir: '/x' })).toThrow(/\{runDir\}/)
    const unknown = { schedule: { tools: { ...profile.schedule.tools, fix: ['Read(/{caseDir}/**)'] } } }
    expect(() => sessionTools(unknown, 'D', '/r', { runDir: '/a', worktree: '/b', fixDir: '/c' })).toThrow(/\{caseDir\}/)
  })

  // Security audit H1: session B allows Read and Edit of hand/**, which held the passwords, the setup pins and the
  // created-app ids within the hand agent's reach. Its deny rules keep hand/secrets out of its file tools
  // (hand-login.sh and hand-setup.sh still read it: deny rules do not apply to a script's own file reads).
  it('session B denies Read and Edit of hand/secrets (it keeps Bash for run.sh, playwright-cli and the scripts)', () => {
    const rules = sessionDenyRules('B', '/r')
    expect(rules).toContain('Read(//r/output/automation-review/**/hand/secrets/**)')
    expect(rules).toContain('Edit(//r/output/automation-review/**/hand/secrets/**)')
    expect(rules).not.toContain('Bash')
  })
})

describe('renderPrompt', () => {
  it('fills every {{KEY}}', () => {
    expect(renderPrompt('Run {{PROFILE}} at {{RUN_DIR}}; again {{PROFILE}}.', { PROFILE: 'afternoon', RUN_DIR: '/d/r & s' })).toBe('Run afternoon at /d/r & s; again afternoon.')
  })

  it('a placeholder without a value is an error, never sent as is', () => {
    expect(() => renderPrompt('Run {{PROFILE}} {{MISSING}}', { PROFILE: 'a' })).toThrow(/MISSING/)
  })
})

describe('sessionOutcome', () => {
  const after = { runId: 'afternoon:2026-11-16', state: 'handed-off' }

  it('a new run since the session started is the run it worked on', () => {
    expect(sessionOutcome({ beforeRunId: 'afternoon:2026-11-13', openRunId: null, after })).toEqual({ runId: 'afternoon:2026-11-16', state: 'handed-off' })
    expect(sessionOutcome({ beforeRunId: null, openRunId: null, after })).toEqual({ runId: 'afternoon:2026-11-16', state: 'handed-off' })
  })

  it('the run it was told to resume counts even when no new run appeared', () => {
    expect(sessionOutcome({ beforeRunId: 'afternoon:2026-11-16', openRunId: 'afternoon:2026-11-16', after })).toEqual({ runId: 'afternoon:2026-11-16', state: 'handed-off' })
  })

  it('no new run and nothing resumed: no run (the latest run is an older one)', () => {
    expect(sessionOutcome({ beforeRunId: 'afternoon:2026-11-16', openRunId: null, after })).toEqual({ runId: null, state: 'skipped', reason: 'no-run' })
    expect(sessionOutcome({ beforeRunId: null, openRunId: null, after: null })).toEqual({ runId: null, state: 'skipped', reason: 'no-run' })
  })
})

describe('scheduleLine', () => {
  const base = { slot: '2026-11-16T05:30:00Z', profile: 'afternoon', startedAt: '2026-11-16T05:30:05Z', endedAt: '2026-11-16T06:20:00Z' }

  it('a session line validates', () => {
    const line = scheduleLine({ ...base, session: 'A', runId: 'afternoon:2026-11-16', state: 'handed-off', exitCode: 0 })
    expect(line).toEqual({ ...base, runId: 'afternoon:2026-11-16', session: 'A', state: 'handed-off', exitCode: 0 })
    expect(validateScheduleLine(line)).toEqual({ ok: true, errors: [] })
  })

  it('a gate skip has no session and no run, and says why', () => {
    const line = scheduleLine({ ...base, session: null, runId: null, state: 'skipped', exitCode: 0, reason: 'not-due' })
    expect(line).toMatchObject({ session: null, runId: null, reason: 'not-due' })
    expect(validateScheduleLine(line).ok).toBe(true)
  })

  it('the trigger is an additive field that still validates', () => {
    const line = scheduleLine({ ...base, session: 'A', runId: 'afternoon:2026-11-16', state: 'handed-off', exitCode: 0, trigger: 'grok-bot' })
    expect(line.trigger).toBe('grok-bot')
    expect(validateScheduleLine(line).ok).toBe(true)
  })

  it('an empty or missing reason is left out', () => {
    expect('reason' in scheduleLine({ ...base, session: 'A', runId: null, state: 'skipped', exitCode: null, reason: '' })).toBe(false)
  })
})

describe('lineDestination (SPEC-scheduler F2: hourly not-due fires stay out of schedule-log.jsonl)', () => {
  const skip = (reason, slot = '2026-11-16T05:30:00Z') => ({ slot, profile: 'afternoon', runId: null, session: null, state: 'skipped', exitCode: 0, reason })
  const logged = [skip('disabled'), { ...skip('disabled'), profile: 'reporteditor', slot: '2026-11-18T05:30:00Z' }]

  it('a not-due skip goes to the fire log only', () => {
    expect(lineDestination(skip('not-due'), [])).toBe('fires')
  })

  it.each(['round-pending', 'round-already-reviewed'])('a %s gate skip goes to the fire log only (hourly fires must not bury the slot lines)', (reason) => {
    expect(lineDestination(skip(reason), [])).toBe('fires')
  })

  it('a disabled skip is logged once per slot; later fires of that slot go to the fire log', () => {
    expect(lineDestination(skip('disabled', '2026-11-18T05:30:00Z'), logged)).toBe('schedule-log')
    expect(lineDestination(skip('disabled'), logged)).toBe('fires')
  })

  it.each(['lock-held', 'no-binary', 'no-playwright-cli', 'inside-agent-session', 'gate-error'])('a %s skip is logged', (reason) => {
    expect(lineDestination(skip(reason), logged)).toBe('schedule-log')
  })

  it('a session line is always logged, even one that made no run', () => {
    expect(lineDestination({ ...skip('no-run'), session: 'A' }, [])).toBe('schedule-log')
    expect(lineDestination({ ...skip('not-due'), session: 'B' }, [])).toBe('schedule-log')
  })
})

describe('pickFields', () => {
  it('reads dot paths (array indexes too); null and missing are empty, objects are JSON', () => {
    const v = { due: true, open: null, profiles: [{ latest: { runId: 'r', state: 's' } }], n: 0 }
    expect(pickFields(v, ['due', 'open.runDir', 'profiles.0.latest.runId', 'n', 'nope.x', 'profiles.0.latest'])).toEqual(['true', '', 'r', '0', '', '{"runId":"r","state":"s"}'])
  })
})
