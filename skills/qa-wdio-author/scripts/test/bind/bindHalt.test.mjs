import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isOperatorAskHalt } from '../../../../../lib/run-trace/operatorHalt.mjs'
import { BIND_MAP_SKELETON } from '../../lib/bind/validateBindMap.mjs'
import { bindHaltMarkdown, formatBindHalt } from '../../lib/halt/bindHalt.mjs'
import { writeBindHalt } from '../../lib/halt/writeHalt.mjs'

const BASE = Object.freeze({
  feature: 'BCED-5250',
  runId: '20260824T000000Z-abcd1234',
})

const CHECKLIST = [
  'Home objects already on **both** Automation users’ Libraries (`homeDashboard` for privilege Home; `homeReport` at least on the eligible user)',
  'Folder objects visible to **both** users at `folderPath`',
  'Names unique on that Home / in that folder (click-by-name)',
  'IDs from this Automation environment, not QBT / Feature lab',
  'Skill does not publish or share',
]

describe('formatBindHalt', () => {
  const missing = formatBindHalt({
    ...BASE,
    errors: ['--bind-map is required (no default)'],
  })
  const invalid = formatBindHalt({
    ...BASE,
    bindMap: '/tmp/bad.json',
    errors: ['bind-map is not valid JSON', 'password is forbidden'],
  })

  it('emits packed bind-unconfirmed for a missing map', () => {
    expect(missing).toContain('HALT_REASON: bind-unconfirmed')
    expect(missing).toContain('PHASE: bind')
    expect(missing).toContain('NEXT_ACTION:')
    expect(missing).toContain('--bind-map <path>')
    expect(missing).toContain('--resume')
    expect(missing).toContain('--run-id 20260824T000000Z-abcd1234')
    expect(missing).toContain('bash skills/qa-wdio-author/scripts/run.sh BCED-5250')
    expect(missing).toContain('--bind-map is required (no default)')
  })

  it('shares HALT_REASON bind-unconfirmed for an invalid map', () => {
    expect(invalid).toContain('HALT_REASON: bind-unconfirmed')
    expect(invalid).toContain('PHASE: bind')
    expect(invalid).toContain('--bind-map /tmp/bad.json')
    expect(invalid).toContain('bind-map is not valid JSON')
  })

  it('is classified as an operator-ask halt', () => {
    expect(isOperatorAskHalt(missing)).toBe(true)
    expect(isOperatorAskHalt(invalid)).toBe(true)
  })

  it('never echoes a password value', () => {
    const halt = formatBindHalt({
      ...BASE,
      errors: ['password is forbidden'],
    })
    expect(halt).toMatch(/password/)
    expect(halt).not.toMatch(/secret/i)
    expect(halt).not.toMatch(/super-secret/)
  })
})

describe('bindHaltMarkdown', () => {
  const structured = formatBindHalt({
    ...BASE,
    errors: ['--bind-map is required (no default)'],
  })
  const markdown = bindHaltMarkdown(structured)

  it('wraps the structured halt and includes the empty skeleton', () => {
    expect(markdown).toContain('# Halt — bind')
    expect(markdown).toContain(structured)
    expect(markdown).toContain(JSON.stringify(BIND_MAP_SKELETON, null, 2))
    expect(markdown).toContain('"id": ""')
    expect(markdown).toContain('"folderPath": [\n    ""\n  ]')
  })

  it('lists the visibility checklist and forbids standing GUIDs and passwords', () => {
    for (const line of CHECKLIST) {
      expect(markdown).toContain(line)
    }
    expect(markdown).not.toMatch(/[0-9A-Fa-f]{32}/)
    expect(markdown).not.toMatch(/Tutorial/i)
    expect(markdown).not.toMatch(/password/i)
  })

  it('is classified as an operator-ask halt', () => {
    expect(isOperatorAskHalt(markdown)).toBe(true)
  })
})

describe('writeBindHalt', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-halt-bind-'))
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
  })

  it('writes halt_bind.md with skeleton and checklist', async () => {
    const structured = formatBindHalt({
      ...BASE,
      errors: ['--bind-map is required (no default)'],
    })
    await writeBindHalt(runDir, bindHaltMarkdown(structured))
    const text = readFileSync(join(runDir, 'halt_bind.md'), 'utf8')
    expect(text).toContain('HALT_REASON: bind-unconfirmed')
    expect(text).toContain('NEXT_ACTION:')
    expect(text).toContain('--bind-map')
    expect(text).toContain('--resume')
    expect(text).toContain(JSON.stringify(BIND_MAP_SKELETON, null, 2))
    expect(isOperatorAskHalt(text)).toBe(true)
  })
})
