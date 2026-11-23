import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadPack } from '../../lib/rules/pack.mjs'
import { decide } from '../../lib/rules/decide.mjs'
import { SIGNAL_IDS } from '../../lib/adapters/wdio-jenkins/signals.mjs'
import { jobCase, kase } from './fixtures.mjs'

const PACK_PATH = join(dirname(fileURLToPath(import.meta.url)), '../../../rules/wdio-jenkins.json')
const LOADED = loadPack(readFileSync(PACK_PATH, 'utf8'), { signalIds: SIGNAL_IDS, adapter: 'wdio-jenkins' })
const AT = '2026-11-18T05:00:00Z'
const one = (c, jobStates = {}) => {
  const out = decide([c], LOADED, { decidedAt: AT, jobStates })
  return { d: out.decided[0] ?? null, p: out.pending[0] ?? null, errors: out.errors }
}
const MJ = 'MultiJob parent: failed children LibraryWeb_Report_DerivedElements #23, Menubar #1031'

describe('rules/wdio-jenkins.json', () => {
  it('loads against the adapter signal vocabulary', () => {
    expect(LOADED.errors).toEqual([])
    expect(LOADED.pack.rules.map((r) => r.id)).toEqual([
      'R-NA-JOB', 'R-NA-CONSOLE', 'R-NA-MULTIJOB', 'R-ENV-TRIGGER', 'R-ENV-NETWORK',
      'R-SEL-INVALID', 'R-FLAKY', 'R-SERVER-ERR', 'R-DATA-STABLE',
    ])
  })

  it('params: hand window 3, carry 14, duplicate window 7 days (SPEC-duplicates-and-login D1)', () => {
    expect(LOADED.pack.params).toEqual({ handWindowDays: 3, carryForwardMaxDays: 14, duplicateWindowDays: 7 })
  })

  it('R-SEL-INVALID stays a prior; KNOWN is never in the pack', () => {
    const sel = LOADED.pack.rules.find((r) => r.id === 'R-SEL-INVALID')
    expect(sel).toMatchObject({ family: 'prior', then: { prior: 'SCRIPT', terminal: false } })
    expect(LOADED.pack.rules.some((r) => r.then.class === 'KNOWN')).toBe(false)
  })
})

describe('handoff.permissionPatterns (SPEC-handoff "Allowed actions")', () => {
  it('lists the reviewed permission words', () => {
    expect(LOADED.pack.handoff.permissionPatterns).toEqual([
      'save', 'subscri', 'share', 'delete', 'remove', 'send', 'publish', 'create', 'schedule', 'export', 'email', 'certif',
    ])
  })
})

describe('terminal rules: fires / does not fire', () => {
  it('R-NA-JOB fires on a not-built job, not on a failed one', () => {
    expect(one(jobCase('ContextualLinking', 'no completed build'), { ContextualLinking: 'not-built' }).d.prose.notes)
      .toBe('Job not-built; no completed build.')
    expect(one(jobCase('X', 'console has no failed TC list'), { X: 'failed' }).d).toBeNull()
  })

  it('R-NA-CONSOLE fires on an unreadable console, not on a read one', () => {
    const { d } = one(jobCase('U', 'console unreadable: exit 10', { evidence: [] }))
    expect(d.decision.decidedBy).toBe('rule:R-NA-CONSOLE')
    expect(d.prose.notes).toBe('Console unreadable: console unreadable: exit 10.')
    expect(one(jobCase('U', 'console has no failed TC list')).d).toBeNull()
  })

  it('R-NA-MULTIJOB names the children from the reason; not when a trigger failed', () => {
    const { d } = one(jobCase('Parent', MJ, { signals: ['multijob-parent', 'retry-single'] }))
    expect(d.decision).toMatchObject({ class: 'NOT ASSESSED', decidedBy: 'rule:R-NA-MULTIJOB' })
    expect(d.prose.notes).toBe("MultiJob parent: its failures are its children's (LibraryWeb_Report_DerivedElements #23, Menubar #1031)")
    const trig = one(jobCase('Parent', `${MJ}; trigger failure at console:L9`, { signals: ['multijob-parent', 'trigger-failed'] }))
    expect(trig.d.decision.decidedBy).toBe('rule:R-ENV-TRIGGER')
  })

  it('R-ENV-TRIGGER: a TC case is ENV; a MultiJob parent that cannot trigger children is ENV too', () => {
    expect(one(kase({ signals: ['npm-install-failed', 'retry-single'] })).d.decision).toMatchObject({ class: 'ENV', decidedBy: 'rule:R-ENV-TRIGGER' })
    const { d } = one(jobCase('Parent', 'MultiJob parent: failed children none; trigger failure at console:L4', { signals: ['trigger-failed'] }))
    expect(d.decision).toMatchObject({ class: 'ENV', decidedBy: 'rule:R-ENV-TRIGGER' })
    expect(d.prose.notes).toBe('Pipeline failure (trigger-failed) at console:L1.')
    expect(one(kase({ signals: ['network', 'retry-flaky'] })).d).toBeNull()
  })

  it('R-ENV-NETWORK needs network, consistent retries and no data/screenshot signal', () => {
    expect(one(kase({ signals: ['network', 'retry-consistent'] })).d.decision.decidedBy).toBe('rule:R-ENV-NETWORK')
    expect(one(kase({ signals: ['network', 'retry-flaky'] })).d).toBeNull()
    expect(one(kase({ signals: ['network', 'screenshot-mismatch', 'retry-consistent'] })).d).toBeNull()
  })
})

describe('prior rules: fires / does not fire', () => {
  it.each([
    ['R-SEL-INVALID', ['invalid-selector', 'retry-single'], 'SCRIPT'],
    ['R-FLAKY', ['element-not-found', 'retry-flaky'], 'SCRIPT'],
    ['R-SERVER-ERR', ['api-5xx', 'retry-consistent'], 'POSSIBLE PROD'],
    ['R-SERVER-ERR', ['error-dialog', 'retry-consistent'], 'POSSIBLE PROD'],
    ['R-DATA-STABLE', ['assertion-data', 'retry-consistent'], 'POSSIBLE PROD'],
  ])('%s fires on %j', (id, signals, prior) => {
    expect(one(kase({ signals })).p).toMatchObject({ prior, rulesFired: [id] })
  })

  it.each([
    [['error-dialog', 'retry-single']],
    [['assertion-data', 'retry-single']],
    [['element-not-found', 'retry-consistent']],
    [['screenshot-mismatch', 'retry-consistent']],
  ])('no prior on %j (element-not-found and screenshots have no rule on purpose)', (signals) => {
    expect(one(kase({ signals })).p).toMatchObject({ prior: null, rulesFired: [] })
  })
})
