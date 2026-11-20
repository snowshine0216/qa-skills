// fileReadyFor: session C's work list from a data root (planted runs, the approvals registry, the clock).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { appendFileSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { approvalsPath } from '../../lib/handoff/io.mjs'
import { fileReadyFor } from '../../lib/file/readyIo.mjs'
import { PROFILES_DIR } from '../../lib/runstate/loadProfile.mjs'
import { plantFailProduct, runFolder } from './readyFixture.mjs'

const committed = JSON.parse(readFileSync(join(PROFILES_DIR, 'afternoon.json'), 'utf8'))
const withJira = { ...committed, handoff: { ...committed.handoff, jira: { project: 'BCIN', issueType: 'Bug' } } }
const NOW = new Date('2026-11-20T06:00:00Z')

let root
beforeEach(() => { root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-ready-'))) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('fileReadyFor', () => {
  it('an approved FAIL PRODUCT with handoff.jira configured is ready, with its run, case and evidence', async () => {
    const caseId = plantFailProduct(root, { date: '2026-11-18' })
    expect(await fileReadyFor({ dataRoot: root, profile: withJira, now: NOW })).toEqual([
      { runId: 'afternoon:2026-11-18', runDir: runFolder(root, 'afternoon', '2026-11-18'), caseId, tcId: 'TC85654', evidence: expect.stringMatching(/^hand\/.+\/REPRO\.md$/) },
    ])
  })

  it('nothing is ready without handoff.jira (no field is guessed)', async () => {
    plantFailProduct(root, { date: '2026-11-18' })
    const { jira, ...handoff } = committed.handoff
    expect(await fileReadyFor({ dataRoot: root, profile: { ...committed, handoff }, now: NOW })).toEqual([])
  })

  it('not approved, or older than 30 days → not ready', async () => {
    plantFailProduct(root, { date: '2026-11-18', approved: false })
    plantFailProduct(root, { date: '2026-10-19', tc: 'TC1' })
    expect(await fileReadyFor({ dataRoot: root, profile: withJira, now: NOW })).toEqual([])
  })

  it('an unreadable approvals or outcomes registry → nothing ready (it could hide a filed ticket)', async () => {
    plantFailProduct(root, { date: '2026-11-18' })
    appendFileSync(approvalsPath(root), 'not json\n')
    expect(await fileReadyFor({ dataRoot: root, profile: withJira, now: NOW })).toEqual([])
  })

  it('no runs at all → []', async () => {
    expect(await fileReadyFor({ dataRoot: root, profile: withJira, now: NOW })).toEqual([])
  })
})
