// The interactive fix's start stamp and its output check (fix/sessionIo.mjs), on a real temp folder.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FIX_SESSION_FILE, planSince, readFixSession, writeFixSession } from '../../lib/fix/sessionIo.mjs'

const CASE = 'afternoon:2026-11-19:wdio-jenkins:LibraryHome:TC76714'
let dir

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'ar-fix-session-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('writeFixSession / readFixSession', () => {
  it('round-trips the stamp of the case; another case, a missing or broken file read as null', async () => {
    expect(await readFixSession(dir, CASE)).toBeNull()
    await writeFixSession(dir, { caseId: CASE, startedAt: '2026-11-21T10:00:00Z', manifest: '/m.json' })
    expect(await readFixSession(dir, CASE)).toEqual({ caseId: CASE, startedAt: '2026-11-21T10:00:00Z', manifest: '/m.json' })
    expect(await readFixSession(dir, `${CASE}_2`)).toBeNull()
    writeFileSync(join(dir, FIX_SESSION_FILE), '{')
    expect(await readFixSession(dir, CASE)).toBeNull()
  })
})

describe('planSince', () => {
  it('true only for a plan file written at or after the start', async () => {
    const plan = join(dir, 'work', 'fix_plan.json')
    expect(await planSince(plan, '2026-11-21T10:00:00Z')).toBe(false)
    mkdirSync(join(dir, 'work'))
    writeFileSync(plan, '{}')
    utimesSync(plan, new Date('2026-11-21T10:00:05Z'), new Date('2026-11-21T10:00:05Z'))
    expect(await planSince(plan, '2026-11-21T10:00:00Z')).toBe(true)
    utimesSync(plan, new Date('2026-11-21T09:59:59Z'), new Date('2026-11-21T09:59:59Z'))
    expect(await planSince(plan, '2026-11-21T10:00:00Z')).toBe(false)
  })
})
