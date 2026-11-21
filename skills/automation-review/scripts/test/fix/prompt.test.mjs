// The fix prompt, one source for both triggers (owner decision 2026-11-21: fixes run from any session): the shared
// rules (prompts/fix-rules.md) go into the scheduled frame (scheduled/prompts/session-d.md) and the interactive frame
// (prompts/fix-interactive.md) at {{FIX_RULES}}. Pure composition, then the real files.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FIX_RULES_SLOT, withFixRules } from '../../lib/fix/prompt.mjs'
import { FIX_RULES_FILE, readInteractiveFixTemplate, readScheduledFixTemplate } from '../../lib/fix/promptIo.mjs'
import { handEvidenceLines } from '../../lib/fix/handEvidence.mjs'
import { fixSessionVars } from '../../lib/fix/readyPrompt.mjs'
import { renderPrompt } from '../../lib/schedule/sessionPlan.mjs'

const SKILL = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

describe('withFixRules', () => {
  it('puts the rules at the one {{FIX_RULES}} slot of the frame', () => {
    expect(FIX_RULES_SLOT).toBe('{{FIX_RULES}}')
    expect(withFixRules('head\n\n{{FIX_RULES}}\n\ntail', 'R {{CASE_ID}}')).toBe('head\n\nR {{CASE_ID}}\n\ntail')
  })

  it('throws when the frame has no slot or more than one (a frame without the rules is never sent)', () => {
    expect(() => withFixRules('no slot', 'R')).toThrow(/FIX_RULES/)
    expect(() => withFixRules('{{FIX_RULES}} {{FIX_RULES}}', 'R')).toThrow(/FIX_RULES/)
  })
})

describe('the composed fix templates', () => {
  const rules = readFileSync(FIX_RULES_FILE, 'utf8')
  const vars = {
    PROFILE: 'afternoon', DATA_ROOT: '/data', HAND_EVIDENCE: handEvidenceLines(null),
    ...fixSessionVars({ entry: { caseId: 'afternoon:2026-11-19:wdio-jenkins:LibraryHome:TC76714', tcId: 'TC76714', job: 'LibraryHome', approvedAt: '2026-11-20T09:00:00Z' }, profileId: 'afternoon', dataRoot: '/data', build: 812 }),
  }

  it('the rules file lives with the skill prompts and holds the shared rules', () => {
    expect(FIX_RULES_FILE).toBe(join(SKILL, 'prompts', 'fix-rules.md'))
    expect(rules).toMatch(/locator and interaction-step changes only/i)
    expect(rules).toMatch(/the agent writes, the CLI acts/i)
    expect(rules).toMatch(/no\s+shell and no command to run/)
  })

  it('both triggers carry the same rules, verbatim', async () => {
    expect(await readInteractiveFixTemplate()).toContain(rules.trim())
    expect(await readScheduledFixTemplate()).toContain(rules.trim())
  })

  it('the interactive frame: no scheduler claim, no "nobody at the keyboard", ends with FIX-RESULT / FIX-STOP', async () => {
    const text = await readInteractiveFixTemplate()
    expect(text).not.toContain('scheduled.sh')
    expect(text).not.toMatch(/nobody is at the keyboard/i)
    expect(text).not.toMatch(/SCHEDULED-(RESULT|STOP)/)
    expect(text).toContain('run.sh fix-resume')
    expect(text).toContain('`FIX-RESULT: fix=<planned|proposals-only> case={{CASE_ID}}`')
    expect(text).toContain('`FIX-STOP: <the reason in a few words>`')
    expect(text).not.toMatch(/bash skills\//)
  })

  it('each template fills completely from the case values (no placeholder left)', async () => {
    for (const template of [await readInteractiveFixTemplate(), await readScheduledFixTemplate()]) {
      const prompt = renderPrompt(template, vars)
      expect(prompt).not.toMatch(/\{\{[A-Z_]+\}\}/)
      expect(prompt).toContain('/data/output/automation-review/fix-worktrees/afternoon/LibraryHome-TC76714')
    }
  })

  it('"The case" lists the hand evidence; step 1 reads it first and takes a FAIL SCRIPT\'s notes as the primary diagnosis', () => {
    const theCase = rules.slice(rules.indexOf('## The case'), rules.indexOf('## Steps'))
    expect(theCase).toContain('\n{{HAND_EVIDENCE}}\n')
    const step1 = rules.slice(rules.indexOf('1. '), rules.indexOf('\n2. '))
    expect(step1).toMatch(/read the hand result and its REPRO\.md first/i)
    expect(step1).toMatch(/verdict is `FAIL SCRIPT`, its `notes` are the primary\s+diagnosis/)
    expect(step1).toContain('`attempt-<n>.json`')
    expect(step1).toMatch(/Read nothing under `hand\/secrets\/`, no `cases\/\*\.json`/)
  })

  it('the filled prompt carries the hand evidence line (or "hand evidence: none") in both triggers', async () => {
    for (const template of [await readInteractiveFixTemplate(), await readScheduledFixTemplate()]) {
      expect(renderPrompt(template, vars)).toContain('\n- hand evidence: none\n')
    }
  })
})
