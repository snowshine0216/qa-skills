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
  it('is version 3.6.0', () => {
    expect(front).toMatch(/^version: 3\.6\.0$/m)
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
