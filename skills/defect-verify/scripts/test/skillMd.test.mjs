// The SKILL.md contract for auto mode (docs/2026-11-27-defect-verify-auto-mode/SPEC.md section A).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const md = readFileSync(resolve(import.meta.dirname, '..', '..', 'SKILL.md'), 'utf8')
const front = /^---\n([\s\S]*?)\n---/.exec(md)?.[1] ?? ''
const section = (title) => md.split(/^## /m).find((s) => s.startsWith(title)) ?? ''

describe('defect-verify SKILL.md (auto mode)', () => {
  it('is version 3.4.0 and its description names auto mode as the default', () => {
    expect(front).toMatch(/^version: 3\.4\.0$/m)
    const description = /^description: (.*)$/m.exec(front)?.[1] ?? ''
    expect(description).toMatch(/auto mode \(the default\)/i)
    expect(description).toMatch(/interactive/i)
  })
  it('documents start --mode, list --mine and the owner verb', () => {
    expect(md).toContain('run.sh start <KEY> [--mode auto|interactive]')
    expect(md).toContain('run.sh list [--mine] [--json]')
    expect(md).toContain('run.sh owner <KEY> --json')
  })
  it('has an Auto mode section: no approve gates, comment and label for every verdict, pass closes, mention the QA owner', () => {
    const auto = section('Auto mode')
    expect(auto).not.toBe('')
    expect(auto).toMatch(/no `approve-cases` or `approve-verdict`/)
    expect(auto).toMatch(/every verdict/i)
    expect(auto).toMatch(/pass.*clos/i)
    expect(auto).toMatch(/to: \[accountId\]/)
    expect(auto).toMatch(/source: none/)
  })
  it('the queue scope is the consumption QA owners, --mine for your own', () => {
    const queue = section('Queue')
    expect(queue).toContain('lib/qa-owners/consumption.json')
    expect(queue).toContain('--mine')
  })
})
