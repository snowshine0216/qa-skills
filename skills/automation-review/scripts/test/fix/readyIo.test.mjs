// fixReadyFor: session D's work list from a data root (planted runs, the approvals registry, the clock).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { appendFileSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { approvalsPath } from '../../lib/handoff/io.mjs'
import { fixReadyFor } from '../../lib/fix/readyIo.mjs'
import { PROFILES_DIR } from '../../lib/runstate/loadProfile.mjs'
import { plantFixable, runFolder } from './readyFixture.mjs'

const committed = JSON.parse(readFileSync(join(PROFILES_DIR, 'afternoon.json'), 'utf8'))
const planOnly = { ...committed, handoff: { ...committed.handoff, fix: { mode: 'plan-only', maxPerRun: 3 } } }
const NOW = new Date('2026-11-20T06:00:00Z')

let root
beforeEach(() => { root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-fix-ready-'))) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('fixReadyFor', () => {
  it('an approved SCRIPT case in an approved-draft profile is ready, with its run, case and approval', async () => {
    const caseId = plantFixable(root, { date: '2026-11-18', approvedAt: '2026-11-19T09:00:00Z' })
    expect(await fixReadyFor({ dataRoot: root, profile: committed, now: NOW })).toEqual([
      { runId: 'afternoon:2026-11-18', runDir: runFolder(root, 'afternoon', '2026-11-18'), caseId, tcId: 'TC76714', job: 'LibraryHome', approvedAt: '2026-11-19T09:00:00Z' },
    ])
  })

  it('nothing in a plan-only profile, nothing unapproved', async () => {
    plantFixable(root, { date: '2026-11-18', approvedAt: '2026-11-19T09:00:00Z' })
    expect(await fixReadyFor({ dataRoot: root, profile: planOnly, now: NOW })).toEqual([])
    const fresh = realpathSync(mkdtempSync(join(tmpdir(), 'ar-fix-ready-')))
    plantFixable(fresh, { date: '2026-11-18' })
    expect(await fixReadyFor({ dataRoot: fresh, profile: committed, now: NOW })).toEqual([])
    rmSync(fresh, { recursive: true, force: true })
  })

  it('at most handoff.fix.maxPerRun, oldest approval first', async () => {
    for (const [i, tc] of ['TC1', 'TC2', 'TC3', 'TC4'].entries()) plantFixable(root, { date: '2026-11-18', tc, approvedAt: `2026-11-19T0${4 - i}:00:00Z` })
    expect((await fixReadyFor({ dataRoot: root, profile: committed, now: NOW })).map((e) => e.tcId)).toEqual(['TC4', 'TC3', 'TC2'])
  })

  it('an unreadable approvals or outcomes registry → nothing ready (it could hide an open PR)', async () => {
    plantFixable(root, { date: '2026-11-18', approvedAt: '2026-11-19T09:00:00Z' })
    appendFileSync(approvalsPath(root), 'not json\n')
    expect(await fixReadyFor({ dataRoot: root, profile: committed, now: NOW })).toEqual([])
  })
})
