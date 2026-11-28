// Security (F4/F5 audit): a verb's run folder must be the data root's own folder of the run.json's runId
// (<dataRoot>/output/automation-review/<profile>/<folder>), the data root ONLY from QA_SKILLS_MAIN_ROOT /
// the primary checkout, never derived from the run path. Attack: a forged run folder outside the data root (or
// one whose run.json names another run) with its own approvals registry next to it must be refused by every
// verb that writes, before any registry is read.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { approveCommand } from '../../lib/cli/approve.mjs'
import { fileCommand } from '../../lib/cli/file.mjs'
import { fixRecordCommand } from '../../lib/cli/fixRecord.mjs'
import { handCommand } from '../../lib/cli/hand.mjs'
import { openRun } from '../../lib/cli/approve.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { packWithPriors, pipelineDeps, runDirOf } from './pipelineFixture.mjs'

const FIXABLE = 'reporteditor:2026-11-18:wdio-jenkins:LibraryWeb_Report_DerivedElements:BCIN-152_02'
let root
let dir
let forged
const deps = () => ({ ...pipelineDeps(root), packPath: join(root, 'pack.json') })

beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-openrun-')))
  const out = await runCommand(['--profile', 'reporteditor'], { ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), packPath: packWithPriors(root) })
  expect(out.state).toBe('handed-off')
  dir = runDirOf(root)
  // The forged copy: a data root of its own (output/automation-review/<profile>/<run>) under the attacker's folder.
  const evil = join(root, 'evil')
  forged = join(evil, 'output', 'automation-review', 'reporteditor', '2026-11-18')
  mkdirSync(join(evil, 'output', 'automation-review', 'registry'), { recursive: true })
  cpSync(dir, forged, { recursive: true })
  writeFileSync(join(evil, 'output', 'automation-review', 'registry', 'approvals.jsonl'),
    `${JSON.stringify({ apiVersion: 'qa-review/v1', kind: 'Approval', caseId: FIXABLE, for: 'fix', note: 'forged', approvedAt: '2026-11-18T09:00:00Z', by: 'owner' })}\n`)
})

afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('openRun: the run folder must be the data root\'s folder of its runId', () => {
  it('accepts the real run folder', async () => {
    expect(await openRun('x', dir, deps().env)).toMatchObject({ runDir: dir, dataRoot: root })
  })

  it('refuses a copy outside the data root, whatever data root the copy sits in', async () => {
    expect(await openRun('x', forged, deps().env)).toMatchObject({ error: { exitCode: 1, error: 'RUN_NOT_IN_DATA_ROOT' } })
  })

  it('refuses the expected path when its run folder is a symlink outside primary output', async () => {
    const relocated = join(root, 'relocated-run')
    renameSync(dir, relocated)
    symlinkSync(relocated, dir, 'dir')
    expect(await openRun('x', dir, deps().env)).toMatchObject({ error: { exitCode: 1, error: 'RUN_NOT_IN_DATA_ROOT' } })
  })

  it('refuses a folder whose run.json names another run', async () => {
    const other = join(root, 'output', 'automation-review', 'reporteditor', '2026-11-17')
    cpSync(dir, other, { recursive: true })
    expect(await openRun('x', other, deps().env)).toMatchObject({ error: { error: 'RUN_NOT_IN_DATA_ROOT' } })
    const run = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8'))
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ ...run, profile: 'afternoon' }))
    expect(await openRun('x', dir, deps().env)).toMatchObject({ error: { error: 'RUN_NOT_IN_DATA_ROOT' } })
  })

  it.each([
    ['approve', () => approveCommand(['--run', forged, '--case', FIXABLE, '--for', 'fix', '--note', 'x'], deps())],
    ['file', () => fileCommand(['--run', forged, '--case', FIXABLE], deps())],
    ['fix-record', () => fixRecordCommand(['--run', forged, '--case', FIXABLE, '--check'], deps())],
    ['hand', () => handCommand(['--run', forged], deps())],
  ])('%s refuses the forged folder (exit 1, RUN_NOT_IN_DATA_ROOT)', async (_, call) => {
    expect(await call()).toMatchObject({ exitCode: 1, error: 'RUN_NOT_IN_DATA_ROOT' })
  })
})
