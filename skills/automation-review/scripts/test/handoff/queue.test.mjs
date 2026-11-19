import { describe, expect, it } from 'vitest'
import { gateStateText, queueMarkdown } from '../../lib/handoff/queue.mjs'

const entry = (target, slug, ready, waitingFor = []) => ({ target, slug, caseIds: [`synth:2026-11-18:wdio-jenkins:J:${slug}`], ready, waitingFor })

describe('gateStateText', () => {
  it.each([
    [entry('qa-test', 'A', true), 'ready'],
    [entry('diagnose', 'B', false, ['owner-approval']), 'waiting for Approval for diagnose'],
    [entry('jira', 'C', false, ['owner-approval']), 'waiting for Approval for jira'],
    [entry('jira', 'D', false, ['hand-product', 'owner-approval']), 'waiting for a hand-confirmed FAIL PRODUCT verdict, Approval for jira'],
  ])('%#', (e, text) => {
    expect(gateStateText(e)).toBe(text)
  })
})

describe('queueMarkdown', () => {
  it('lists every packet with target, file, caseIds and gate state, grouped in target order', () => {
    const text = queueMarkdown('synth:2026-11-18', [
      entry('jira', 'TC2', false, ['owner-approval']),
      entry('qa-test', 'TC1', true),
      entry('fix', 'TC3', true),
      entry('diagnose', 'TC2', false, ['owner-approval']),
    ])
    expect(text).toContain('# Handoff queue — synth:2026-11-18')
    expect(text).toContain('4 packets: 2 ready, 2 waiting.')
    const rows = text.split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| Target'))
    expect(rows).toEqual([
      '| qa-test | qa-test/TC1.md | `synth:2026-11-18:wdio-jenkins:J:TC1` | ready |',
      '| diagnose | diagnose/TC2.md | `synth:2026-11-18:wdio-jenkins:J:TC2` | waiting for Approval for diagnose |',
      '| fix | fix/TC3.md | `synth:2026-11-18:wdio-jenkins:J:TC3` | ready |',
      '| jira | jira/TC2.md | `synth:2026-11-18:wdio-jenkins:J:TC2` | waiting for Approval for jira |',
    ])
    expect(text).toMatch(/nothing is sent, filed or fixed/)
  })

  it('says so when no case is eligible', () => {
    const text = queueMarkdown('synth:2026-11-18', [])
    expect(text).toContain('No packets: no case is eligible for a handoff.')
    expect(text).not.toContain('| Target')
  })

  it('escapes pipes in a caseId', () => {
    expect(queueMarkdown('r:2026-11-18', [{ ...entry('qa-test', 'X', true), caseIds: ['a|b'] }])).toContain('`a\\|b`')
  })
})
