import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { readEvidence, readTicket, ticketPath } from '../../lib/file/evidenceIo.mjs'

const CASE = 'reporteditor:2026-11-18:wdio-jenkins:Menubar:TC85654'
let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'ar-evidence-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('readTicket', () => {
  it('reads handoff/jira/<slug>.ticket.json', async () => {
    expect(ticketPath(CASE)).toBe(`handoff/jira/${slug(CASE)}.ticket.json`)
    mkdirSync(join(dir, 'handoff', 'jira'), { recursive: true })
    writeFileSync(join(dir, ticketPath(CASE)), '{"summary":"s"}')
    expect(await readTicket(dir, CASE)).toEqual({ ticket: { summary: 's' } })
  })

  it('a missing or broken file is a reason naming it', async () => {
    expect((await readTicket(dir, CASE)).reason).toContain('no ticket file')
    mkdirSync(join(dir, 'handoff', 'jira'), { recursive: true })
    writeFileSync(join(dir, ticketPath(CASE)), '{')
    expect((await readTicket(dir, CASE)).reason).toContain('is not JSON')
  })
})

describe('readEvidence', () => {
  it('REPRO.md, its summary line and the attempt screenshots in attempt order', async () => {
    mkdirSync(join(dir, 'hand', 'x'), { recursive: true })
    writeFileSync(join(dir, 'hand', 'x', 'REPRO.md'), '1. Open\nActual: broken\n')
    for (const n of ['attempt-10.png', 'attempt-2.png', 'attempt-1.json', 'other.png']) writeFileSync(join(dir, 'hand', 'x', n), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    expect(await readEvidence(dir, 'hand/x/REPRO.md')).toEqual({ repro: 'hand/x/REPRO.md', shots: ['hand/x/attempt-2.png', 'hand/x/attempt-10.png'], summary: 'Actual: broken' })
  })

  it('null without a REPRO.md path or file', async () => {
    expect(await readEvidence(dir, null)).toBeNull()
    expect(await readEvidence(dir, 'hand/none/REPRO.md')).toBeNull()
  })
})
