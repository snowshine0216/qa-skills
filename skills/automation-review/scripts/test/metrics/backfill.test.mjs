import { afterEach, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { backfill, parseBackfillArgs } from '../../lib/metrics/backfill.mjs'
import { makeRun, RUN_ID } from './fixtures.mjs'
import { sessionJson } from './sessionFixtures.mjs'

const RUN_MJS = join(dirname(fileURLToPath(import.meta.url)), '../../run.mjs')
let roots = []
afterEach(() => { roots.forEach((r) => rmSync(r, { recursive: true, force: true })); roots = [] })
const setup = () => { const f = makeRun(); roots.push(f.root); return f }

const hashes = (dir) => Object.fromEntries(readdirSync(dir, { recursive: true }).map(String).sort()
  .filter((p) => !p.startsWith('metrics') && statSync(join(dir, p)).isFile()).map((p) => [p, createHash('sha256').update(readFileSync(join(dir, p))).digest('hex')]))

describe('parseBackfillArgs', () => {
  it('reads --pipeline and --since, rejects others', () => {
    expect(parseBackfillArgs(['backfill', '--pipeline', 'grid', '--since', '2026-11-01'])).toEqual({ ok: true, args: { pipeline: 'grid', since: '2026-11-01', dryRun: false } })
    expect(parseBackfillArgs(['backfill'])).toEqual({ ok: true, args: { pipeline: null, since: null, dryRun: false } })
    expect(parseBackfillArgs(['backfill', '--dry-run', '--since', '2026-11-01'])).toEqual({ ok: true, args: { pipeline: null, since: '2026-11-01', dryRun: true } })
    expect(parseBackfillArgs(['backfill', '--pipeline']).ok).toBe(false)
    expect(parseBackfillArgs(['backfill', '--since', 'x']).ok).toBe(false)
    expect(parseBackfillArgs(['nope']).ok).toBe(false)
  })
})

describe('backfill', () => {
  it('writes metrics for existing runs and changes nothing else in the run folder', async () => {
    const { root, runDir } = setup()
    const before = hashes(runDir)
    const out = await backfill({ dataRoot: root, env: { CLAUDE_PROJECTS_DIR: `${root}/none` }, now: new Date('2026-11-26T08:00:00Z'), args: { pipeline: null, since: null, dryRun: false } })
    expect(out).toMatchObject({ runs: 1, records: 4, invalid: 0, unavailable: 3 })
    expect(existsSync(join(runDir, 'metrics'))).toBe(true)
    expect(hashes(runDir)).toEqual(before)
  })

  it('filters by pipeline and by --since', async () => {
    const { root } = setup()
    const run = (args) => backfill({ dataRoot: root, env: { CLAUDE_PROJECTS_DIR: `${root}/none` }, now: new Date(), args: { dryRun: false, ...args } })
    expect((await run({ pipeline: 'customapp', since: null })).runs).toBe(0)
    expect((await run({ pipeline: 'grid', since: null })).runs).toBe(1)
    expect((await run({ pipeline: null, since: '2026-12-01' })).runs).toBe(0)
  })

  it('maps a legacy run with no round or pipeline by its view and library version', async () => {
    const { root, runDir } = setup()
    const { writeFileSync } = await import('node:fs')
    const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...run, round: undefined, profile: 'afternoon' }))
    await backfill({ dataRoot: root, env: { CLAUDE_PROJECTS_DIR: `${root}/none` }, now: new Date('2026-11-26T08:00:00Z'), args: { pipeline: 'grid', since: null, dryRun: false } })
    const file = readdirSync(join(runDir, 'metrics')).find((n) => n.startsWith('review_run'))
    expect(JSON.parse(readFileSync(join(runDir, 'metrics', file), 'utf8'))).toMatchObject({ round_id: 'grid@11.6.1200.0167', product_area: 'grid' })
  })
})

// The scheduled session files (logs/sessions/<profile>-<UTC start>-<letter>.json) and their schedule-log lines.
const NOW = new Date('2026-11-26T08:00:00Z')
const ENV_OF = (root) => ({ CLAUDE_PROJECTS_DIR: `${root}/none` })
const scheduleLine = (session, runId, startedAt, endedAt) => ({ slot: '2026-11-26T00:00:00Z', profile: 'grid', runId, session, startedAt, endedAt, state: 'handed-off', exitCode: 0 })
const plantSessions = (root) => {
  const dir = join(root, 'output', 'automation-review', 'logs', 'sessions')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'grid-20261126T070000Z-A.json'), JSON.stringify(sessionJson({ session_id: 'sched-a-1' })))
  writeFileSync(join(dir, 'grid-20261126T070000Z-A.err.log'), '')
  writeFileSync(join(dir, 'grid-fires.jsonl'), '')
  writeFileSync(join(dir, 'grid-20261125T070000Z-B.json'), JSON.stringify(sessionJson({ session_id: 'sched-b-0' })))
  const registry = join(root, 'output', 'automation-review', 'registry')
  mkdirSync(registry, { recursive: true })
  writeFileSync(join(registry, 'schedule-log.jsonl'), `${JSON.stringify(scheduleLine('A', RUN_ID, '2026-11-26T07:00:00Z', '2026-11-26T07:04:00Z'))}\n`)
}
const treeHashes = (root) => {
  const dir = join(root, 'output', 'automation-review')
  return Object.fromEntries(readdirSync(dir, { recursive: true }).map(String).sort()
    .filter((p) => statSync(join(dir, p)).isFile()).map((p) => [p, createHash('sha256').update(readFileSync(join(dir, p))).digest('hex')]))
}
const reviewRunOf = (runDir) => JSON.parse(readFileSync(join(runDir, 'metrics', readdirSync(join(runDir, 'metrics')).find((n) => n.startsWith('review_run'))), 'utf8'))

describe('backfill: the saved scheduled sessions (logs/sessions)', () => {
  const run = (root, over = {}) => backfill({ dataRoot: root, env: ENV_OF(root), now: NOW, args: { pipeline: null, since: null, dryRun: false, ...over } })

  it('--dry-run writes nothing and lists each session file: letter, run id, reported usd, status', async () => {
    const { root } = setup()
    await run(root)
    plantSessions(root)
    const before = treeHashes(root)
    const out = await run(root, { dryRun: true })
    expect(treeHashes(root)).toEqual(before)
    expect(out).toMatchObject({ dryRun: true, runs: 1, records: 0 })
    expect(out.sessions).toEqual([
      { file: 'grid-20261125T070000Z-B.json', letter: 'B', runId: null, caseId: null, usd: 3.16, status: 'no-run-id' },
      { file: 'grid-20261126T070000Z-A.json', letter: 'A', runId: RUN_ID, caseId: null, usd: 3.16, status: 'added' },
    ])
  })

  it('a real backfill applies each session after the run records, and a second one changes nothing', async () => {
    const { root, runDir } = setup()
    plantSessions(root)
    const out = await run(root)
    expect(out.sessions.find((s) => s.letter === 'A')).toMatchObject({ runId: RUN_ID, status: 'added' })
    // No transcript here, so the run's own attempts are unavailable and the record stays unavailable (every cost null).
    expect(reviewRunOf(runDir).attempts.at(-1)).toMatchObject({ kind: 'scheduled-analyze', cost_source: 'reported' })
    expect(reviewRunOf(runDir).context.reported_session_ids).toBe('sched-a-1')
    expect((await run(root)).sessions.find((s) => s.letter === 'A').status).toBe('unchanged')
  })

  it('a session of a run outside --since is left out', async () => {
    const { root } = setup()
    plantSessions(root)
    expect((await run(root, { since: '2026-12-01', dryRun: true })).sessions).toEqual([])
  })
})

describe('run.sh metrics backfill (subprocess)', () => {
  it('--dry-run on a temp QA_SKILLS_MAIN_ROOT prints the sessions and writes nothing', () => {
    const { root } = setup()
    plantSessions(root)
    const before = treeHashes(root)
    const out = spawnSync(process.execPath, [RUN_MJS, 'metrics', 'backfill', '--dry-run'], { env: { ...process.env, QA_SKILLS_MAIN_ROOT: root, CLAUDE_PROJECTS_DIR: join(root, 'none') }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(out.status).toBe(0)
    const body = JSON.parse(out.stdout.split('\n')[0])
    expect(body).toMatchObject({ command: 'metrics backfill', dryRun: true, records: 0 })
    expect(body.sessions.map((s) => [s.letter, s.runId, s.status])).toEqual([['B', null, 'no-run-id'], ['A', RUN_ID, 'no-record']])
    expect(treeHashes(root)).toEqual(before)
  })

  it('prints one JSON summary with a temp QA_SKILLS_MAIN_ROOT and writes the files', () => {
    const { root, runDir } = setup()
    const out = spawnSync(process.execPath, [RUN_MJS, 'metrics', 'backfill'], { env: { ...process.env, QA_SKILLS_MAIN_ROOT: root, CLAUDE_PROJECTS_DIR: join(root, 'none') }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(out.status).toBe(0)
    expect(JSON.parse(out.stdout.split('\n')[0])).toMatchObject({ command: 'metrics backfill', runs: 1, records: 4, invalid: 0 })
    expect(existsSync(join(runDir, 'metrics'))).toBe(true)
  })
})
