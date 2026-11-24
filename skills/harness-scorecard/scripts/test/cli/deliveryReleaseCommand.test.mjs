// `run.sh delivery-release list | add <r> | remove <r>` (SPEC-feature-delivery §3.1 CLI parity): the
// same validation, Jira check and file as the page. Real temp data roots; Jira is the in-process fake.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { deliveryReleaseCommand } from '../../lib/cli/deliveryReleaseCommand.mjs'
import { createReleaseCheck } from '../../lib/readers/delivery/featureCheck.mjs'
import { baseWorld, fakeRun, population } from '../readers/delivery/fakeJira.mjs'

const SKILL_ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const NOW = '2026-11-24T08:00:00.000Z'

describe('deliveryReleaseCommand', () => {
  let root, paths, world
  const run = (args) => deliveryReleaseCommand(paths, args, {
    releaseCheck: createReleaseCheck({ run: (...a) => fakeRun(world)(...a) }), now: () => NOW, asOf: () => '2026-11-24',
  })
  const lines = () => {
    const file = join(paths.dir, 'delivery-releases.jsonl')
    return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []
  }

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'fd-release-cli-'))
    paths = dataPaths(root)
    world = baseWorld({ populations: { '26.12': population(), '27.1': population('27.1', 1000) } })
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('list prints each tracked release with its state', async () => {
    expect(await run(['list'])).toEqual({ exitCode: 0, releases: [{ release: '26.12', releaseDate: null, state: 'never synced', lastSync: null }] })
  })

  it('add checks Jira, stores one line and does not sync (it says how)', async () => {
    expect(await run(['add', '27.1'])).toEqual({
      exitCode: 0, added: '27.1', releases: ['27.1', '26.12'],
      hint: 'Not synced yet. Run: run.sh collect --sources delivery --release 27.1',
    })
    expect(lines()).toEqual([{ at: NOW, action: 'add', release: '27.1' }])
  })

  it('validation refusals exit 1 and store nothing', async () => {
    expect(await run(['add', '27.x'])).toEqual({ exitCode: 1, error: 'BAD_RELEASE' })
    expect(await run(['add', '26.12'])).toEqual({ exitCode: 1, error: 'ALREADY_TRACKED' })
    expect(await run(['add', '27.3'])).toEqual({ exitCode: 1, error: 'NO_FEATURES', release: '27.3' })
    expect(await run(['remove', '27.1'])).toEqual({ exitCode: 1, error: 'NOT_TRACKED' })
    expect(await run(['rename', '27.1'])).toMatchObject({ exitCode: 1, error: 'USAGE' })
    expect(await run([])).toMatchObject({ exitCode: 1, error: 'USAGE' })
    expect(lines()).toEqual([])
  })

  it('a Jira failure exits 2 and stores nothing', async () => {
    world = { ...world, fail: { 'features:27.1': 'AUTH' } }
    expect(await run(['add', '27.1'])).toEqual({ exitCode: 2, error: 'JIRA_UNREACHABLE', code: 'AUTH' })
    expect(lines()).toEqual([])
  })

  it('remove stores one line; the release leaves the list', async () => {
    expect(await run(['remove', '26.12'])).toEqual({ exitCode: 0, removed: '26.12', releases: [] })
    expect(lines()).toEqual([{ at: NOW, action: 'remove', release: '26.12' }])
    expect(await run(['list'])).toEqual({ exitCode: 0, releases: [] })
  })
})

describe('run.mjs delivery-release list (subprocess)', () => {
  it('prints the tracked releases of a temp data root and exits 0', () => {
    const main = mkdtempSync(join(tmpdir(), 'fd-release-smoke-'))
    try {
      const result = spawnSync(process.execPath, ['scripts/run.mjs', 'delivery-release', 'list'], {
        cwd: SKILL_ROOT, env: { ...process.env, QA_SKILLS_MAIN_ROOT: main }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
      })
      expect(result.status).toBe(0)
      expect(JSON.parse(result.stdout)).toMatchObject({
        apiVersion: 'harness-scorecard/v1', exitCode: 0, releases: [{ release: '26.12', state: 'never synced' }],
      })
    } finally { rmSync(main, { recursive: true, force: true }) }
  }, NODE_TIMEOUT_MS + 5000)
})
