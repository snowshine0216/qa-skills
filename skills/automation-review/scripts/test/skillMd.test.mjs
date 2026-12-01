// SKILL.md lint (CLAUDE.md "Skill Structure", SPEC-review-run "SKILL.md"): frontmatter, the
// commands, what to do at SPAWN_MANIFEST for each runtime, the manifests in order, owner gates,
// outputs and the task metrics contract.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const TEXT = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../SKILL.md'), 'utf8')

const frontmatter = () => {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(TEXT)
  return m ? Object.fromEntries(m[1].split('\n').map((l) => /^([a-z-]+):\s*(.*)$/.exec(l)).filter(Boolean).map((x) => [x[1], x[2]])) : null
}

describe('SKILL.md frontmatter', () => {
  it('has name, a one-line description and the command', () => {
    const fm = frontmatter()
    expect(fm).not.toBeNull()
    expect(fm.name).toBe('automation-review')
    expect(fm.description.length).toBeGreaterThan(20)
    expect(fm.description).not.toMatch(/stub|in progress/i)
    expect(fm.command).toBe('bash skills/automation-review/scripts/run.sh')
  })
})

describe('SKILL.md body', () => {
  it('lists the commands', () => {
    for (const cmd of ['run --profile', 'resume --run', '--finalize', '--no-judge', '--dry-run', 'status', 'list', 'show --case', '--self-test', 'known list']) {
      expect(TEXT, cmd).toContain(cmd)
    }
  })

  it('lists the schedule commands (T23, F2): status and set with weekdays, time and on/off; no install / uninstall', () => {
    expect(TEXT).toContain('schedule status --profile <id>')
    expect(TEXT).not.toMatch(/schedule install|schedule uninstall|install\|status|LaunchAgent/)
    expect(TEXT).toMatch(/schedule set --profile <id> \[--days mon,wed,fri\] \[--at HH:MM\] \[--enable\|--disable\]/)
    expect(TEXT).toContain('schedule-settings.jsonl')
  })

  it('documents the scheduler (T24): schedule due, scheduled.sh, its sessions, exit codes and the log', () => {
    expect(TEXT).toContain('schedule due --profile <id> [--force]')
    expect(TEXT).toContain('scripts/scheduled.sh <profile> [--force]')
    expect(TEXT).toMatch(/ADR 0054/)
    expect(TEXT).toMatch(/schedule\.model[\s\S]*schedule\.tools/)
    expect(TEXT).toContain('schedule-log.jsonl')
    expect(TEXT).toMatch(/124/)
  })

  it('documents the Grok-bot trigger (F2): --trigger, the bot instructions, and the quiet not-due fires', () => {
    expect(TEXT).toContain('scripts/scheduled.sh <profile> [--force] [--trigger grok-bot|terminal]')
    expect(TEXT).toContain('scheduled/grok-bot.md')
    expect(TEXT).toMatch(/GROK_SESSION_ID/)
    expect(TEXT).toContain('<profile>-fires.jsonl')
  })

  it('documents the action indicators (SPEC-actions F3): the Action column, approve --for fix and its gate, approved-draft', () => {
    expect(TEXT).toContain('--for diagnose|jira|hand-action|fix')
    expect(TEXT).toMatch(/Action column/)
    expect(TEXT).toContain('cases[].actions')
    expect(TEXT).toMatch(/awaiting-approval or failed/)
    expect(TEXT).toContain('approved-draft')
    expect(TEXT).not.toMatch(/owner set `implement`/)
  })

  it('documents filing (SPEC-actions F4): run.sh file, its gate, the ticket file, session C and fileReady', () => {
    expect(TEXT).toContain('file --run <run folder> --case <caseId>')
    expect(TEXT).toContain('handoff/jira/<slug>.ticket.json')
    expect(TEXT).toContain('handoff/jira/<slug>.result.json')
    expect(TEXT).toContain('ai-discovered')
    expect(TEXT).toMatch(/Session C[\s\S]*schedule\.tools\.file/)
    expect(TEXT).toContain('fileReady')
    expect(TEXT).toContain('scheduled/prompts/session-{a,b,c,d}.md')
    expect(TEXT).toContain('AUTOMATION_REVIEW_SESSION_C_TIMEOUT_S')
  })

  it('documents fixing (SPEC-actions F5): approve --for fix, session D, run.sh fix-record and fixReady', () => {
    expect(TEXT).toContain('fix-record --run <run folder> --case <caseId>')
    expect(TEXT).toContain('handoff/fix/<slug>.result.json')
    expect(TEXT).toMatch(/Session D[\s\S]*schedule\.tools\.fix/)
    expect(TEXT).toContain('fixReady')
    expect(TEXT).toContain('AUTOMATION_REVIEW_SESSION_D_TIMEOUT_S')
    expect(TEXT).toMatch(/ADR 0055/)
    expect(TEXT).toMatch(/--mode approved-draft/)
    expect(TEXT).toMatch(/draft PR/)
  })

  // Owner decision 2026-11-21: a fix runs from any session, any time; scheduled.sh session D is one trigger, never the only one.
  it('folds fixes into the interactive flow: fix → dispatch → fix-resume, any session; session D one trigger of the same verbs', () => {
    expect(TEXT).toContain('fix --run <run folder> --case <caseId>')
    expect(TEXT).toContain('fix-resume --run <run folder> --case <caseId> [--finalize]')
    expect(TEXT).toMatch(/approve --for fix` → `fix` → dispatch → `fix-resume`/)
    expect(TEXT).toMatch(/any session, any time/)
    expect(TEXT).toContain('automation-review-fix')
    expect(TEXT).not.toMatch(/draft PRs happen on the next scheduled fire/)
    expect(TEXT).not.toMatch(/Never edit, fix or commit the test repo/)
  })

  it('states the fix gate: only through fix / fix-resume or session D, approved cases, draft PRs only, never merged', () => {
    expect(TEXT).toMatch(/only through `fix` \/ `fix-resume` or session D/)
    expect(TEXT).toMatch(/approved cases only/)
    expect(TEXT).toMatch(/draft PRs only, never merged or marked ready/)
    expect(TEXT).toMatch(/never edits web-dossier outside the fix worktree/)
  })

  it('says what to do at SPAWN_MANIFEST for Claude Code, Copilot, Codex and Grok, then RESUME', () => {
    expect(TEXT).toContain('SPAWN_MANIFEST:')
    expect(TEXT).toContain('RESUME:')
    expect(TEXT).toMatch(/Claude Code[\s\S]*subagent_type[\s\S]*agentName/)
    expect(TEXT).toMatch(/verbatim/)
    expect(TEXT).toMatch(/in parallel/)
    expect(TEXT).toContain('runSubagent({ agentName')
    expect(TEXT).toMatch(/Codex[\s\S]*\.codex\/agents\//)
    expect(TEXT).toContain('spawn_subagent(')
    expect(TEXT).toContain('docs/reference/grok-subagent-dispatch.md')
  })

  // SPEC-hand-check "Clarified (2026-11-22): batches, not a cap".
  it('the hand check runs every runnable check in batches of handCheck.maxCases: no deferral, --finalize closes only the current batch', () => {
    expect(TEXT).not.toContain('(the rest deferred: `cap`)')
    expect(TEXT).toContain('batches of `handCheck.maxCases`')
    expect(TEXT).toContain('hand/manifest-batch-<n>.json')
    expect(TEXT).not.toContain('Deferred (finalized)')
    expect(TEXT).toContain('`hand-resume --finalize` closes only the current batch')
  })

  it('names the manifests in order: judge, optional repair, synth, hand, fix', () => {
    const judge = TEXT.indexOf('judgment/manifest.json')
    const repair = TEXT.indexOf('judgment/repair/manifest.json')
    const synth = TEXT.indexOf('judgment/synth-manifest.json')
    const at = TEXT.indexOf('## At `SPAWN_MANIFEST:`')
    const hand = TEXT.indexOf('`hand/manifest.json`', at)
    const fix = TEXT.indexOf('`handoff/fix/<slug>/manifest.json`', at)
    expect(judge).toBeGreaterThan(-1)
    expect(repair).toBeGreaterThan(judge)
    expect(synth).toBeGreaterThan(repair)
    expect(hand).toBeGreaterThan(synth)
    expect(fix).toBeGreaterThan(hand)
  })

  it('documents the handoff: approve only when the owner asks (own words as --note), handoff status, handoff/ (T15)', () => {
    expect(TEXT).toContain('approve --run')
    expect(TEXT).toContain('--cluster')
    expect(TEXT).toContain('handoff status --run')
    expect(TEXT).toMatch(/approve[^\n]*only when the owner asks/i)
    expect(TEXT).toMatch(/owner's (own )?words[^\n]*--note/i)
    expect(TEXT).toContain('handoff/QUEUE.md')
    expect(TEXT).toContain('approvals.jsonl')
    expect(TEXT).toContain('handed-off')
    expect(TEXT).not.toMatch(/end at `?rendered/)
  })

  it('documents outcomes: outcome add only when the owner or the checker reports it, outcome list, clearance (T16)', () => {
    expect(TEXT).toContain('outcome add --case')
    expect(TEXT).toContain('outcome list')
    expect(TEXT).toMatch(/`outcome add`[^\n]*only when the owner \(or the person who did the check\) reports it/i)
    expect(TEXT).toContain('outcomes.jsonl')
    expect(TEXT).toContain('GROK_OPEN_CALLS_UNAVAILABLE')
    expect(TEXT).toMatch(/clearance/i)
    expect(TEXT).toMatch(/known-promoted/)
  })

  it('documents the hand check: hand / hand-resume, sequential dispatch, owner gates, hand/ outputs (T17/T18)', () => {
    expect(TEXT).toContain('hand --run')
    expect(TEXT).toContain('hand-resume --run')
    expect(TEXT).toContain('hand/manifest.json')
    expect(TEXT).toMatch(/hand\/manifest\.json[^\n]*one (request )?at a time/i)
    expect(TEXT).toContain('automation-review-hand')
    expect(TEXT).toMatch(/hand-action[^\n]*before `hand`/)
    expect(TEXT).toMatch(/hand-action[^\n]*unlocks nothing for scripted actions/)
    expect(TEXT).toMatch(/every action in the script's Actions list/)
    expect(TEXT).not.toMatch(/stops at an unapproved one/)
    expect(TEXT).toContain('hand/secrets/')
    expect(TEXT).toContain('hand/HAND-REPORT.md')
    expect(TEXT).toContain('re-rendered')
    expect(TEXT).toContain('versions/')
  })

  it('states the owner gates and where outputs live', () => {
    expect(TEXT).toMatch(/owner/i)
    expect(TEXT).toMatch(/never file/i)
    expect(TEXT).toContain('output/automation-review/')
    expect(TEXT).toContain('review-summary.json')
    expect(TEXT).toContain('receipts/')
    expect(TEXT).toContain('trace/')
  })

  it('records task metrics without invoking the retired usage recorder', () => {
    expect(TEXT).toContain('qa-task-metrics/v1')
    expect(TEXT).not.toContain('bin/qa-skills-telemetry')
  })

  it('tells the calling agent to name the duplicates of a run to the owner (R-DUP, SPEC-duplicates-and-login D1)', () => {
    expect(TEXT).toContain('`duplicates: [{ caseId, tcId, of, ofDate, decided, jira? }]`')
    expect(TEXT).toMatch(/After a run, name each duplicate to the owner: the TC, the earlier run \(`of`, `ofDate`\) and the ticket \(`jira`\)/)
  })

  it('stays tight', () => {
    expect(TEXT.split('\n').length).toBeLessThan(130)
  })
})
