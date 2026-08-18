import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..')
const RUN_SH = join(REPO_ROOT, 'skills/qa-plan-orchestrator/scripts/run.sh')

function makeRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'fqpo-runsh-life-'))
  mkdirSync(join(dir, 'context'), { recursive: true })
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  return dir
}

function readEvents(runDir) {
  if (!existsSync(join(runDir, 'cost_events.jsonl'))) return []
  return readFileSync(join(runDir, 'cost_events.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
}

function writePhaseStub(runDir, body) {
  const stubPath = join(runDir, 'runPhaseStub.mjs')
  writeFileSync(stubPath, body, 'utf8')
  return stubPath
}

describe('run.sh lifecycle cost events', () => {
  it('stops before opening cost tracking or dispatching when legacy review migration fails', { timeout: 70_000 }, () => {
    const runDir = makeRunDir()
    try {
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({
        feature_id: 'BCIN-TEST',
        generator: 'comprehensive',
        current_phase: 'phase_5b_checkpoint_refactor',
        return_to_phase: 'phase5a',
        phase5a_round: 5,
        phase5b_round: 1,
      }), 'utf8')
      writeFileSync(join(runDir, 'run.json'), '{}', 'utf8')
      const phaseStub = writePhaseStub(runDir, "console.log('PHASE_STUB_DISPATCHED')\n")

      const result = spawnSync('bash', [RUN_SH, 'BCIN-TEST', '--resume', '--dry-run'], {
        cwd: REPO_ROOT,
        env: {
          ...process.env,
          FQPO_RUN_DIR: runDir,
          FQPO_RUN_PHASE_BIN: phaseStub,
          SPAWN_BRIDGE: 'orchestrator',
        },
        encoding: 'utf8',
        timeout: 60_000,
      })

      expect(result.status).not.toBe(0)
      expect(result.stderr).toContain('HALT_LEGACY_REVIEW_MIGRATION')
      expect(result.stdout).not.toContain('PHASE_STUB_DISPATCHED')
      expect(readEvents(runDir)).toEqual([])
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('does not record a cost row when a phase is skipped as already complete', { timeout: 70_000 }, () => {
    const runDir = makeRunDir()
    try {
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({
        feature_id: 'BCIN-TEST',
        generator: 'comprehensive',
        current_phase: 'phase_7_finalization',
      }), 'utf8')
      const phaseStub = writePhaseStub(runDir, `
const [phaseId] = process.argv.slice(2)
console.log(\`PHASE_ALREADY_COMPLETE: \${phaseId}\`)
`)

      const result = spawnSync('bash', [RUN_SH, 'BCIN-TEST', '--resume', '--dry-run'], {
        cwd: REPO_ROOT,
        env: {
          ...process.env,
          FQPO_RUN_DIR: runDir,
          FQPO_RUN_PHASE_BIN: phaseStub,
          SPAWN_BRIDGE: 'orchestrator',
        },
        encoding: 'utf8',
        timeout: 60_000,
      })

      expect(result.status).toBe(0)
      const events = readEvents(runDir)
      expect(events).toEqual([])
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('leaves a lifecycle attempt open when a manifest is emitted', { timeout: 70_000 }, () => {
    const runDir = makeRunDir()
    try {
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({
        feature_id: 'BCIN-TEST',
        generator: 'comprehensive',
        current_phase: 'phase_3_coverage_mapping',
        phase4a_round: 0,
      }), 'utf8')
      const manifestPath = join(runDir, '.manifest.json')
      writeFileSync(manifestPath, '{"requests":[]}', 'utf8')
      const phaseStub = writePhaseStub(runDir, `
const [phaseId] = process.argv.slice(2)
if (phaseId === 'phase4a') console.log('SPAWN_MANIFEST: ${manifestPath}')
else console.log(\`PHASE_ALREADY_COMPLETE: \${phaseId}\`)
`)

      const result = spawnSync('bash', [RUN_SH, 'BCIN-TEST', '--resume', '--dry-run'], {
        cwd: REPO_ROOT,
        env: {
          ...process.env,
          FQPO_RUN_DIR: runDir,
          FQPO_RUN_PHASE_BIN: phaseStub,
          SPAWN_BRIDGE: 'orchestrator',
        },
        encoding: 'utf8',
        timeout: 60_000,
      })

      expect(result.status).toBe(0)
      const events = readEvents(runDir)
      expect(events).toEqual([
        expect.objectContaining({ kind: 'start', stage: 'phase4a', attempt: 1 }),
      ])
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
