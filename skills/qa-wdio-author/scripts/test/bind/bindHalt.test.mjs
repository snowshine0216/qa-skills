import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isOperatorAskHalt } from '../../../../../lib/run-trace/operatorHalt.mjs'
import { bindMapSkeleton } from '../../lib/bind/bindSkeleton.mjs'
import { deriveBindRequirements } from '../../lib/bind/bindRequirements.mjs'
import { bindHaltMarkdown, formatBindHalt } from '../../lib/halt/bindHalt.mjs'
import { writeBindHalt } from '../../lib/halt/writeHalt.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'

const BASE = Object.freeze({
  feature: 'FEAT-SYN',
  runId: '20260824T000000Z-abcd1234',
})

function proseRequirements() {
  return deriveBindRequirements(loadContractFixture('prose-shape')).requirements
}

function proseMarkdown(structured) {
  return bindHaltMarkdown(structured, { requirements: proseRequirements() })
}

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
    expect(missing).toContain('bash skills/qa-wdio-author/scripts/run.sh FEAT-SYN')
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
  const markdown = proseMarkdown(structured)
  const skeleton = JSON.stringify(bindMapSkeleton(proseRequirements()), null, 2)

  it('wraps the structured halt and includes the declared-key skeleton', () => {
    expect(markdown).toContain('# Halt — bind')
    expect(markdown).toContain(structured)
    expect(markdown).toContain(skeleton)
    expect(markdown).toContain('"targetFolder"')
    expect(markdown).toContain('"folderPath"')
    expect(markdown).toContain('"id": ""')
  })

  it('lists a generic checklist for declared keys only', () => {
    expect(markdown).toContain('targetFolder')
    expect(markdown).toContain('folderPath')
    expect(markdown).toMatch(/environment/i)
    expect(markdown).toMatch(/unique/i)
    expect(markdown).toMatch(/does not publish/i)
    expect(markdown).not.toMatch(/Home objects/)
    expect(markdown).not.toMatch(/Home \/ Folder/)
    expect(markdown).not.toMatch(/homeDashboard/)
    expect(markdown).not.toMatch(/homeReport/)
    expect(markdown).not.toMatch(/folderDocument/)
    expect(markdown).not.toMatch(/folderReport/)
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

  it('writes halt_bind.md with declared skeleton and generic checklist', async () => {
    const structured = formatBindHalt({
      ...BASE,
      errors: ['--bind-map is required (no default)'],
    })
    const markdown = proseMarkdown(structured)
    await writeBindHalt(runDir, markdown)
    const text = readFileSync(join(runDir, 'halt_bind.md'), 'utf8')
    expect(text).toContain('HALT_REASON: bind-unconfirmed')
    expect(text).toContain('NEXT_ACTION:')
    expect(text).toContain('--bind-map')
    expect(text).toContain('--resume')
    expect(text).toContain(JSON.stringify(bindMapSkeleton(proseRequirements()), null, 2))
    expect(text).not.toMatch(/homeDashboard/)
    expect(isOperatorAskHalt(text)).toBe(true)
  })
})
