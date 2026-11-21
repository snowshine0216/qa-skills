import { describe, expect, it } from 'vitest'
import { validateOutcome } from '../../../../../lib/qa-review/index.mjs'
import { commentBody, descriptionBody, jiraLinkedEvent, pickExisting, reproSummary, searchJql, sessionRef } from '../../lib/file/compose.mjs'

const CASE_ID = 'reporteditor:2026-11-18:wdio-jenkins:Menubar:TC85654'
const kase = { caseId: CASE_ID, caseKey: 'wdio-jenkins:Menubar:TC85654', tcId: 'TC85654', job: 'Menubar' }
const ticket = {
  summary: 'File menu has no Close item', description: 'The File menu lists no Close item.', steps: '1. Open the report\n2. Click File',
  expected: 'Close is listed', actual: 'Close is missing', environment: 'Library web, Chrome', comment: 'Seen again today.',
}
const evidence = { repro: 'hand/x/REPRO.md', shots: ['hand/x/attempt-1.png', 'hand/x/attempt-2.png'], summary: 'Actual: Close is missing' }
const where = { runId: 'reporteditor:2026-11-18', reviewDate: '2026-11-18' }

describe('searchJql: an open ticket naming the TC id, in the profile project', () => {
  // Security L9: only a ticket the bot could have filed (label ai-discovered) is commented on, never a person's ticket.
  it('scopes to the project, unresolved tickets labelled ai-discovered, matching summary or description', () => {
    expect(searchJql({ project: 'BCIN', tcId: 'TC85654' }))
      .toBe('project = "BCIN" AND statusCategory != Done AND labels = "ai-discovered" AND (summary ~ "\\"TC85654\\"" OR description ~ "\\"TC85654\\"")')
  })

  it('escapes quotes and backslashes', () => {
    expect(searchJql({ project: 'A"B', tcId: 'T\\1' })).toContain('project = "A\\"B"')
  })
})

describe('pickExisting', () => {
  it('takes the oldest key (lowest number), or null', () => {
    expect(pickExisting(['BCIN-120', 'BCIN-99', 'BCIN-1000'])).toBe('BCIN-99')
    expect(pickExisting([])).toBeNull()
  })
})

describe('reproSummary: the REPRO.md line a comment quotes', () => {
  it('prefers the Actual line, else the first non-empty line, markup trimmed', () => {
    expect(reproSummary('1. Open the report\n2. Click File\nExpect: Close\nActual: Close is missing\n')).toBe('Actual: Close is missing')
    expect(reproSummary('\n# Open the report as the user\n2. Click')).toBe('Open the report as the user')
    expect(reproSummary('')).toBeNull()
  })
})

describe('commentBody and descriptionBody', () => {
  it('a comment: the agent note, the run date, the REPRO summary and the evidence file names', () => {
    const text = commentBody({ ticket, kase, where, evidence })
    expect(text.startsWith('Seen again today.\n\n')).toBe(true)
    expect(text).toContain('automation-review 2026-11-18 (run reporteditor:2026-11-18): hand check of TC85654 (Menubar) ended FAIL PRODUCT.')
    expect(text).toContain('Repro: Actual: Close is missing')
    expect(text).toContain('Screenshots: attempt-1.png, attempt-2.png')
    expect(text).toContain('Run folder evidence: hand/x/REPRO.md, hand/x/attempt-1.png, hand/x/attempt-2.png')
  })

  it('a description: the ticket sections, then an evidence section naming the TC id (a later search finds it)', () => {
    const text = descriptionBody({ ticket, kase, where, evidence })
    expect(text).toMatch(/^The File menu lists no Close item\.\n\n## Steps to reproduce\n1\. Open the report\n2\. Click File\n\n## Expected\nClose is listed\n\n## Actual\nClose is missing\n\n## Environment\nLibrary web, Chrome\n\n## Evidence\n/)
    expect(text).toContain('Test case: TC85654 (Menubar)')
    expect(text).toContain('Screenshots (attached): attempt-1.png, attempt-2.png')
  })

  it('no screenshots and no summary still compose', () => {
    const text = commentBody({ ticket, kase, where, evidence: { repro: 'hand/x/REPRO.md', shots: [], summary: null } })
    expect(text).toContain('Screenshots: none')
    expect(text).not.toContain('Repro:')
  })
})

describe('jiraLinkedEvent', () => {
  const base = { kase, approval: '2026-11-19T06:00:00Z', evidence, observedAt: '2026-11-19T07:00:00Z', ref: 'claude:abc' }

  it('a filed ticket: settles the case acted on, key in value.jira, a valid Outcome', () => {
    const o = jiraLinkedEvent({ ...base, key: 'BCIN-77', mode: 'filed', commented: false })
    expect(o).toMatchObject({
      kind: 'Outcome', event: 'jira-linked', caseKey: kase.caseKey, settles: CASE_ID,
      value: { jira: 'BCIN-77', url: 'https://strategyagile.atlassian.net/browse/BCIN-77', mode: 'filed', commented: false, approval: '2026-11-19T06:00:00Z', evidence: ['hand/x/REPRO.md', 'hand/x/attempt-1.png', 'hand/x/attempt-2.png'] },
      source: { kind: 'areview-file', ref: 'claude:abc' }, observedAt: '2026-11-19T07:00:00Z',
    })
    expect(validateOutcome(o)).toEqual({ ok: true, errors: [] })
  })

  it('a linked ticket carries commented: true', () => {
    const o = jiraLinkedEvent({ ...base, key: 'BCIN-5', mode: 'linked-existing', commented: true })
    expect(o.value).toMatchObject({ mode: 'linked-existing', commented: true })
    expect(validateOutcome(o).ok).toBe(true)
  })
})

describe('sessionRef', () => {
  it('names the agent session, else the verb', () => {
    expect(sessionRef({ CLAUDE_CODE_SESSION_ID: 'abc' })).toBe('claude:abc')
    expect(sessionRef({})).toBe('run.sh file')
  })
})
