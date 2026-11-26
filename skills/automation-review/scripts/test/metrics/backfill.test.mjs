import { afterEach, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { backfill, parseBackfillArgs } from '../../lib/metrics/backfill.mjs'
import { makeRun } from './fixtures.mjs'

const RUN_MJS = join(dirname(fileURLToPath(import.meta.url)), '../../run.mjs')
let roots = []
afterEach(() => { roots.forEach((r) => rmSync(r, { recursive: true, force: true })); roots = [] })
const setup = () => { const f = makeRun(); roots.push(f.root); return f }

const hashes = (dir) => Object.fromEntries(readdirSync(dir, { recursive: true }).map(String).sort()
  .filter((p) => !p.startsWith('metrics') && statSync(join(dir, p)).isFile()).map((p) => [p, createHash('sha256').update(readFileSync(join(dir, p))).digest('hex')]))

describe('parseBackfillArgs', () => {
  it('reads --pipeline and --since, rejects others', () => {
    expect(parseBackfillArgs(['backfill', '--pipeline', 'grid', '--since', '2026-11-01'])).toEqual({ ok: true, args: { pipeline: 'grid', since: '2026-11-01' } })
    expect(parseBackfillArgs(['backfill'])).toEqual({ ok: true, args: { pipeline: null, since: null } })
    expect(parseBackfillArgs(['backfill', '--since', 'x']).ok).toBe(false)
    expect(parseBackfillArgs(['nope']).ok).toBe(false)
  })
})

describe('backfill', () => {
  it('writes metrics for existing runs and changes nothing else in the run folder', async () => {
    const { root, runDir } = setup()
    const before = hashes(runDir)
    const out = await backfill({ dataRoot: root, env: { CLAUDE_PROJECTS_DIR: `${root}/none` }, now: new Date('2026-11-26T08:00:00Z'), args: { pipeline: null, since: null } })
    expect(out).toMatchObject({ runs: 1, records: 4, invalid: 0, unavailable: 3 })
    expect(existsSync(join(runDir, 'metrics'))).toBe(true)
    expect(hashes(runDir)).toEqual(before)
  })

  it('filters by pipeline and by --since', async () => {
    const { root } = setup()
    const run = (args) => backfill({ dataRoot: root, env: { CLAUDE_PROJECTS_DIR: `${root}/none` }, now: new Date(), args })
    expect((await run({ pipeline: 'customapp', since: null })).runs).toBe(0)
    expect((await run({ pipeline: 'grid', since: null })).runs).toBe(1)
    expect((await run({ pipeline: null, since: '2026-12-01' })).runs).toBe(0)
  })

  it('maps a legacy run with no round or pipeline by its view and library version', async () => {
    const { root, runDir } = setup()
    const { writeFileSync } = await import('node:fs')
    const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...run, round: undefined, profile: 'afternoon' }))
    await backfill({ dataRoot: root, env: { CLAUDE_PROJECTS_DIR: `${root}/none` }, now: new Date('2026-11-26T08:00:00Z'), args: { pipeline: 'grid', since: null } })
    const file = readdirSync(join(runDir, 'metrics')).find((n) => n.startsWith('review_run'))
    expect(JSON.parse(readFileSync(join(runDir, 'metrics', file), 'utf8'))).toMatchObject({ round_id: 'grid@11.6.1200.0167', product_area: 'grid' })
  })
})

describe('run.sh metrics backfill (subprocess)', () => {
  it('prints one JSON summary with a temp QA_SKILLS_MAIN_ROOT and writes the files', () => {
    const { root, runDir } = setup()
    const out = spawnSync(process.execPath, [RUN_MJS, 'metrics', 'backfill'], { env: { ...process.env, QA_SKILLS_MAIN_ROOT: root, CLAUDE_PROJECTS_DIR: join(root, 'none') }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(out.status).toBe(0)
    expect(JSON.parse(out.stdout.split('\n')[0])).toMatchObject({ command: 'metrics backfill', runs: 1, records: 4, invalid: 0 })
    expect(existsSync(join(runDir, 'metrics'))).toBe(true)
  })
})
