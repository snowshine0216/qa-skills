// The SKILL.md contract for auto mode (docs/2026-11-27-defect-verify-auto-mode/SPEC.md section A).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const md = readFileSync(resolve(import.meta.dirname, '..', '..', 'SKILL.md'), 'utf8')
const front = /^---\n([\s\S]*?)\n---/.exec(md)?.[1] ?? ''
const section = (title) => md.split(/^## /m).find((s) => s.startsWith(title)) ?? ''

describe('defect-verify SKILL.md (auto mode)', () => {
  it('its description names auto mode as the default', () => {
    const description = /^description: (.*)$/m.exec(front)?.[1] ?? ''
    expect(description).toMatch(/auto mode \(the default\)/i)
    expect(description).toMatch(/interactive/i)
  })
  it('documents start --mode, list --mine and the owner verb', () => {
    expect(md).toContain('run.sh start <KEY> [--mode auto|interactive]')
    expect(md).toContain('run.sh list [--mine] [--json]')
    expect(md).toContain('run.sh owner <KEY> --json')
  })
  it('documents ungated comments and labels, QA owner mentions and opt-in auto-close', () => {
    const auto = section('Auto mode')
    expect(auto).not.toBe('')
    expect(auto).toMatch(/no `approve-cases` or `approve-verdict`/)
    expect(auto).toMatch(/every verdict/i)
    expect(auto).toMatch(/pass.*open for the QA owner/i)
    expect(auto).toContain('DEFECT_VERIFY_AUTO_CLOSE=true')
    expect(auto).toMatch(/assigned to xuyin closes directly/i)
    expect(auto).toMatch(/to: \[accountId\]/)
    expect(auto).toMatch(/source: none/)
  })
  it('the queue scope is the consumption QA owners, --mine for your own', () => {
    const queue = section('Queue')
    expect(queue).toContain('lib/qa-owners/consumption.json')
    expect(queue).toContain('--mine')
  })
})

// docs/2026-11-28-defect-verify-auto-parallel/SPEC.md
describe('defect-verify SKILL.md (auto batch: parallel triage, fallback env, blocked and daily-comment rules)', () => {
  const auto = section('Auto batch')
  it('is version 3.8.0', () => {
    expect(front).toMatch(/^version: 3\.8\.0$/m)
  })
  it('dispatches the Sonnet defect-verify-inclusion agent for every defect in one message, with the stage marker', () => {
    expect(auto).toContain('agentName: "defect-verify-inclusion"')
    expect(auto).toMatch(/one message/i)
    expect(auto).toContain('DEFECT_VERIFY_STAGE=build-inclusion')
  })
  it('triages, then starts the verify bucket without asking', () => {
    expect(auto).toContain('run.sh triage')
    expect(auto).toMatch(/without asking/i)
  })
  it('falls back to tec-l-1183620 for waiting tickets and reuses inventory objects first', () => {
    expect(auto).toContain('tec-l-1183620')
    expect(auto).toContain('inclusion-original.json')
    expect(auto).toContain('strategy-object-inventory/scripts/run.sh query')
    expect(auto).toContain('record')
  })
  it('blocked needs tried workarounds, and one comment a day', () => {
    expect(auto).toContain('workarounds')
    expect(auto).toContain('run.sh comment-today')
    expect(auto).toContain('--edit')
    expect(auto).toContain('Posted by defect-verify (AI).')
  })
})

// docs/2026-11-30-defect-verify-verdicts/SPEC.md V2
describe('defect-verify SKILL.md (fallback toggle, V2)', () => {
  const auto = section('Auto batch')
  const envTable = section('Environment Variables')
  it('the env table documents DEFECT_VERIFY_FALLBACK as off by default', () => {
    expect(envTable).toMatch(/\| `DEFECT_VERIFY_FALLBACK` \| No \|.*`true`.*default.*off/i)
  })
  it('step 2 passes FALLBACK_SLOT only when the fallback is on', () => {
    expect(auto).toMatch(/FALLBACK_SLOT=.*only when.*DEFECT_VERIFY_FALLBACK=true/is)
  })
  it('step 5 runs only with DEFECT_VERIFY_FALLBACK=true; off, the waiting runs are skipped', () => {
    const step5 = /\n5\. [\s\S]*?\n6\. /.exec(auto)?.[0] ?? ''
    expect(step5).toContain('DEFECT_VERIFY_FALLBACK=true')
    expect(step5).toMatch(/off.*wait.*SKIPPED/is)
  })
  it('the inclusion agent substitutes a slot only when the task names FALLBACK_SLOT= (V2.3)', () => {
    const agent = readFileSync(resolve(import.meta.dirname, '..', '..', '..', '..', '.claude', 'agents', 'defect-verify-inclusion.agent.md'), 'utf8')
    expect(agent).toMatch(/names no `FALLBACK_SLOT=`, never substitute a slot/)
  })
  it('the blocked workarounds name the fallback env only when it is on', () => {
    expect(auto).toMatch(/the fallback env \(when it is on\)/)
  })
})

// docs/2026-11-30-defect-verify-verdicts/SPEC.md V3 and the verdict vocabulary
describe('defect-verify SKILL.md (not-testable verdict, V3)', () => {
  const verify = section('Verify one defect')
  it('the verdict table has not-testable with its label, and tells BLOCKED from SKIPPED', () => {
    expect(verify).toMatch(/\| `not-testable` \|.*\| `ai-verify-not-testable` \|/)
    expect(verify).toMatch(/BLOCKED.*attempted and could not run/i)
    expect(verify).toMatch(/SKIPPED.*not attempted.*fix is not in the env/i)
  })
  it('documents the not_testable evidence and its five categories', () => {
    expect(verify).toContain('not_testable: { category, reason }')
    for (const c of ['unsupported-surface', 'needs-hardware', 'needs-human-judgement', 'third-party', 'other']) expect(verify).toContain(`\`${c}\``)
  })
  it('the queue leaves out not-testable defects', () => {
    expect(section('Queue')).toMatch(/ai-verify-not-testable.*left out/is)
  })
  it('the metrics verdict list names NOT_TESTABLE and its category fact', () => {
    const metrics = section('Metrics')
    expect(metrics).toMatch(/FIXED, NOT_FIXED, BLOCKED or NOT_TESTABLE/)
    expect(metrics).toContain('not_testable_category')
  })
})

// docs/2026-11-30-defect-verify-verdicts/SPEC.md V4
describe('defect-verify SKILL.md (awaiting owner and notify-owners, V4)', () => {
  const auto = section('Auto batch')
  it('step 8 runs notify-owners once per batch, after end', () => {
    const step8 = /\n8\. [\s\S]*$/.exec(auto)?.[0] ?? ''
    expect(step8).toMatch(/`end`[\s\S]*run\.sh notify-owners/)
    expect(step8).toMatch(/once per batch/i)
  })
  it('the Auto mode notify-owners line is for a single defect only; batch step 8 is the only batch call', () => {
    const line = /A pass left open[\s\S]*?(?=\n- )/.exec(section('Auto mode'))?.[0] ?? ''
    expect(line).toMatch(/single defect/i)
    expect(line).toMatch(/batch[\s\S]*step 8/i)
    const before8 = auto.split(/\n8\. /)[0]
    expect(before8).not.toContain('run.sh notify-owners')
  })
  it('step 2 reads the fallback toggle with run.sh fallback --json before dispatch, not from triage', () => {
    const step2 = /\n2\. [\s\S]*?(?=\n3\. )/.exec(auto)?.[0] ?? ''
    expect(step2).toContain('run.sh fallback --json')
    expect(step2).not.toMatch(/triage --json/)
  })
  it('notify-owners is idempotent: a run already notified is skipped', () => {
    const step8 = /\n8\. [\s\S]*$/.exec(auto)?.[0] ?? ''
    expect(step8).toMatch(/already[\s\S]*notified[\s\S]*skipped/i)
  })
  it('saves the owner verb output as owner.json for the card', () => {
    expect(section('Auto mode')).toContain('> "<RUN_DIR>/owner.json"')
  })
  it('the env table documents DEFECT_VERIFY_TEAMS_NOTIFY and TEAMS_WEBHOOK_URL', () => {
    const envTable = section('Environment Variables')
    expect(envTable).toMatch(/\| `DEFECT_VERIFY_TEAMS_NOTIFY` \| No \|.*`true`.*default: off/i)
    expect(envTable).toMatch(/\| `DEFECT_VERIFY_AUTO_CLOSE_ASSIGNEES` \| No \|/)
    expect(envTable).toMatch(/\| `TEAMS_WEBHOOK_URL` \|/)
  })
  it('the metrics name awaiting_owner and owner_notified', () => {
    const metrics = section('Metrics')
    expect(metrics).toContain('awaiting_owner')
    expect(metrics).toContain('owner_notified')
  })
  it('the run folder lists owner.json and notify.json', () => {
    const folder = section('Run folder and trace')
    expect(folder).toContain('owner.json')
    expect(folder).toContain('notify.json')
  })
})

// docs/2026-11-30-defect-verify-verdicts/SPEC.md V5
describe('defect-verify SKILL.md (no ready env is NO_ENV, V5)', () => {
  it('the metrics verdict list names NO_ENV for a no-ready-env run with the fallback off', () => {
    expect(section('Metrics')).toMatch(/`NO_ENV`.*no ready env.*fallback.*off/is)
  })
  it('the nextAction UNKNOWN row records no ready env as NO_ENV with no comment, no label, and `end`', () => {
    const row = /\| `UNKNOWN` \|.*$/m.exec(section('Verify one defect'))?.[0] ?? ''
    expect(row).toMatch(/no ready env.*NO_ENV.*no comment.*no label.*`end`/i)
  })
  it('auto batch step 6 records a no-ready-env run as NO_ENV, not blocked', () => {
    const step6 = /\n6\. [\s\S]*?\n7\. /.exec(section('Auto batch'))?.[0] ?? ''
    expect(step6).toMatch(/no ready env.*NO_ENV.*no comment.*no label.*`end`/is)
  })
})
