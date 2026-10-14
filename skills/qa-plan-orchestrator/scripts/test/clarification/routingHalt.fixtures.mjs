
import { afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const TEST_DIR = dirname(fileURLToPath(import.meta.url))

const SKILL_ROOT = resolve(TEST_DIR, '..', '..', '..')

const RUN_PHASE = join(SKILL_ROOT, 'scripts', 'lib', 'runPhase.mjs')

const dirs = []

const tempDir = (prefix) => {
  const d = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(d)
  return d
}

afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

function seedRun(dir, featureId, task) {
  mkdirSync(join(dir, 'context'), { recursive: true })
  writeFileSync(join(dir, 'task.json'), JSON.stringify({ feature_id: featureId, current_phase: 'phase_2_artifact_index', ...task }))
  writeFileSync(join(dir, 'run.json'), JSON.stringify({}))
}

function writeShard(mapDir, featureId, entry) {
  writeFileSync(join(mapDir, `${featureId}.json`), JSON.stringify({ schema_version: 1, feature_key: featureId, entry }))
}

const TAXONOMY_AXES = ['data-type', 'object-type', 'structure-permutation', 'render-mode', 'settings-persistence', 'platform-leg']

const validSpine = (featureId) => ({
  feature_key: featureId,
  dimensions: [],
  platform_matrix: [],
  taxonomy_dispositions: TAXONOMY_AXES.map((axis) => ({ axis, disposition: 'not-applicable', reason: 'fixture' })),
})

function runPhase(featureId, runDir, mapDir, extraEnv = {}) {
  return spawnSync(process.execPath, [RUN_PHASE, 'phase2_5', featureId, runDir], {
    timeout: NODE_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, SPAWN_BRIDGE: 'stub', FQPO_PARITY_MAP_DIR: mapDir, ...extraEnv },
  })
}

const out = (res) => `${res.stdout}${res.stderr}`

const readTask = (runDir) => JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))

export { tempDir, seedRun, writeShard, validSpine, runPhase, out, readTask }
