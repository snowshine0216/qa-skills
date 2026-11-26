// approveWrite (SPEC-actions F3) over a real handed-off pipeline run: what approve writes after the gate.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { approvalRecords } from '../../lib/cli/approve.mjs'
import { recordAndRegenerate, recordOnly } from '../../lib/cli/approveWrite.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { approvalsPath } from '../../lib/handoff/io.mjs'
import { loadProfile } from '../../lib/runstate/loadProfile.mjs'
import { packWithPriors, pipelineDeps, runDirOf } from './pipelineFixture.mjs'

const FIXABLE = 'reporteditor:2026-11-18:wdio-jenkins:LibraryWeb_Report_DerivedElements:BCIN-152_02'
const failing = () => ({ ok: false, errors: ['self-check: forced'] })

let root
let dir
const readText = (path) => readFileSync(path, 'utf8')
const approvals = () => (existsSync(approvalsPath(root)) ? readText(approvalsPath(root)).trim().split('\n').map((l) => JSON.parse(l)) : [])

const input = async (over = {}) => {
  const run = JSON.parse(readText(join(dir, 'run.json')))
  const args = { run: dir, case: FIXABLE, for: 'fix', note: 'owner: fix it', cluster: false }
  const records = approvalRecords({ cases: [{ caseId: FIXABLE }], kase: { caseId: FIXABLE }, args, approvedAt: '2026-11-19T06:00:00Z' })
  const deps = pipelineDeps(root)
  const ctx = { runDir: dir, run, profile: (await loadProfile('reporteditor')).profile, clock: () => new Date('2026-11-19T06:00:00Z'), deps, env: deps.env, home: deps.home, ...over }
  return { ctx, run, args, scope: 'run', dataRoot: root, records }
}

beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-approve-write-')))
  mkdirSync(dirname(approvalsPath(root)), { recursive: true })
  const out = await runCommand(['--profile', 'reporteditor'], { ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), packPath: packWithPriors(root) })
  expect(out.state).toBe('handed-off')
  dir = runDirOf(root)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('recordOnly (awaiting-hand / re-rendered runs)', () => {
  it('records and re-renders without touching run.json or handoff/', async () => {
    const before = readText(join(dir, 'run.json'))
    const out = await recordOnly(await input())
    expect(out).toMatchObject({ state: 'handed-off', path: approvalsPath(root), body: { packets: [], render: { action: 'versioned' } } })
    expect(out.body.notes[0]).toMatch(/handoff\/ is not rebuilt/)
    expect(approvals().map((a) => [a.caseId, a.for])).toEqual([[FIXABLE, 'fix']])
    expect(readText(join(dir, 'run.json'))).toBe(before)
  })

  it('a failed re-render is RENDER_FAILED with the approval recorded and run.json byte-identical', async () => {
    const before = readText(join(dir, 'run.json'))
    const out = await recordOnly(await input({ renderRun: failing }))
    expect(out.error).toMatchObject({ exitCode: 1, error: 'RENDER_FAILED', errors: ['self-check: forced'], approved: [FIXABLE], path: approvalsPath(root) })
    expect(approvals()).toHaveLength(1)
    expect(readText(join(dir, 'run.json'))).toBe(before)
  })
})

describe('recordAndRegenerate (handed-off runs)', () => {
  it('a failed re-render is RENDER_FAILED with the approval recorded and the render error kept in run.json', async () => {
    const out = await recordAndRegenerate(await input({ renderRun: failing }))
    expect(out.error).toMatchObject({ exitCode: 1, error: 'RENDER_FAILED', approved: [FIXABLE] })
    expect(approvals()).toHaveLength(1)
    expect(JSON.parse(readText(join(dir, 'run.json'))).errors).toContain('render: self-check: forced')
  })
})
