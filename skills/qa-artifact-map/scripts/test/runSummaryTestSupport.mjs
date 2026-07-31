import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { outputFolderIdentity } from '../lib/snapshotIdentity.mjs'

export const REPO_ROOT_REAL = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
export const RUN_SH = 'skills/qa-artifact-map/scripts/run.sh'
export const SPAWN_TIMEOUT_MS = 10000

export const makeTmp = () => mkdtempSync(join(tmpdir(), 'qa-artifact-map-dispatch-e2e-'))

export const env = (tmp, extra = {}) => ({
  ...process.env,
  QA_ARTIFACT_MAP_REPO_ROOT: tmp,
  SUBAGENT_RUNTIME: 'copilot',
  ...extra,
})

export function seedQpo(tmp, key, parent = join(tmp, 'output', 'qa-plan-orchestrator')) {
  const outDir = join(parent, key)
  mkdirSync(outDir, { recursive: true })
  writeFileSync(join(outDir, 'qa_plan_final.md'), '# final plan\n')
  writeFileSync(join(outDir, 'halt_phase5a.md'), 'HALT: validator failure\n')
  return outDir
}

export function seedQbt(tmp, key) {
  const outDir = join(tmp, 'output', 'qa-browser-test', key)
  mkdirSync(outDir, { recursive: true })
  writeFileSync(join(outDir, 'task.json'), '{}\n')
  writeFileSync(join(outDir, 'final_report.md'), '# final report\n')
  return outDir
}

export const runMap = (tmp, outDir, args = []) => spawnResilient(
  'bash', [RUN_SH, outDir, ...args],
  { cwd: REPO_ROOT_REAL, encoding: 'utf8', env: env(tmp), timeout: SPAWN_TIMEOUT_MS },
)

export const dispatchDir = (tmp, target, key, outDir) => join(
  tmp,
  'output',
  'qa-artifact-map',
  `${target}-${key}-${outputFolderIdentity(outDir)}`,
)
