// ADR 0055: the draft PR body = the agent-written plan (work/PR.md) + the proposals + the evidence paths
// (relative to the automation-review run folder, never a local absolute path) + the CI build link.
import { describe, expect, it } from 'vitest'
import { draftPrBody, draftPrTitle, proposalTextErrors, proseErrors } from '../../lib/approved/prBody.mjs'

const RUN = '/data/output/automation-review/afternoon/2026-11-19'
const input = (extra = {}) => ({
  prose: '## Fix plan\n\nThe close button moved; the page object now finds it by its test id.\n',
  approval: { areview_run: RUN, case_id: 'afternoon:2026-11-19:wdio-jenkins:Menubar:TC85654', approved_at: '2026-11-20T09:00:00Z' },
  runDir: `${RUN}/handoff/fix/menubar-tc85654`,
  proposals: [{ kind: 'assertion', summary: 'expect the renamed title' }, { kind: 'flagged', flag: 'timeout_increased', summary: 'raise the wait' }],
  evidence: ['work/local-run-1.log', 'work/local-run-2.log', 'work/local-run-3.log'],
  candidateRevision: 'a'.repeat(40),
  ci: { job: 'Menubar', branch: 'areview/afternoon/TC85654', build: 'https://ci.example/job/Menubar/812/' },
  caseIds: ['TC85654'],
  ...extra,
})

describe('draftPrBody', () => {
  it('holds the plan, every proposal, the evidence paths relative to the run folder and the CI build link', () => {
    const body = draftPrBody(input())
    expect(body).toMatch(/^## Fix plan\n\nThe close button moved/)
    expect(body).toContain('## Proposals (not implemented; each needs the owner\'s approval)')
    expect(body).toContain('- assertion: expect the renamed title')
    expect(body).toContain('- flagged (timeout_increased): raise the wait')
    expect(body).toContain('- Local headless runs, 3 of 3 green on aaaaaaaaaaaa: handoff/fix/menubar-tc85654/work/local-run-1.log, handoff/fix/menubar-tc85654/work/local-run-2.log, handoff/fix/menubar-tc85654/work/local-run-3.log')
    expect(body).toContain('- Safety scan (no flags): handoff/fix/menubar-tc85654/work/safety_scan.json')
    expect(body).toContain('- automation-review case afternoon:2026-11-19:wdio-jenkins:Menubar:TC85654, owner approval (fix) 2026-11-20T09:00:00Z')
    expect(body).toContain('- CI rerun: https://ci.example/job/Menubar/812/ (job Menubar, Branch=areview/afternoon/TC85654)')
    expect(body).toMatch(/Draft only/)
    expect(body).not.toContain('/data/output')
  })

  it('says None when there is no proposal', () => {
    expect(draftPrBody(input({ proposals: [] }))).toContain('## Proposals (not implemented; each needs the owner\'s approval)\n\nNone.')
  })
})

describe('draftPrTitle', () => {
  it('names the TCs and the unattended draft', () => {
    expect(draftPrTitle({ caseIds: ['TC85654', 'TC85655'], job: 'Menubar' })).toBe('[areview draft] Menubar TC85654, TC85655: locator / interaction-step fix')
  })
})

describe('proseErrors', () => {
  it('refuses an empty plan, a written password and a local file path', () => {
    expect(proseErrors('')).toEqual(['work/PR.md is empty: write the plan first'])
    expect(proseErrors('login with password: hunter2')).toEqual(['work/PR.md holds a written password'])
    expect(proseErrors('see /Users/me/run/log')).toEqual(['work/PR.md holds a local file path'])
    expect(proseErrors('## Plan\nchanged the locator')).toEqual([])
  })
})

// Checkpoint F M5: the proposal summaries go into the PR body, so they get the prose and token checks too.
describe('proposalTextErrors', () => {
  it('passes plain summaries', () => {
    expect(proposalTextErrors([{ kind: 'assertion', summary: 'expect the renamed title' }], {})).toEqual([])
  })

  it('names the proposal holding a written password, a local file path or a token (never the value)', () => {
    const env = { GH_TOKEN: 'secret-value-123456' }
    expect(proposalTextErrors([
      { kind: 'other', summary: 'log in with password: hunter2' },
      { kind: 'other', summary: 'the log is at /Users/me/run/x.log' },
      { kind: 'assertion', summary: 'use ATATT3xFfGF0abcdefghijklmnopqrstuvwxyz0123' },
      { kind: 'other', summary: 'header secret-value-123456' },
    ], env)).toEqual([
      'proposals[0].summary holds a written password',
      'proposals[1].summary holds a local file path',
      'proposals[2].summary holds an Atlassian API token',
      'proposals[3].summary holds the value of GH_TOKEN',
    ])
  })
})
