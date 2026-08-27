// Review finding #2 on Task 4 ("share one eligibility predicate across serial and
// parallel") — a matrix-path subprocess regression pin. Before that fix, ONLY the
// parallel batch path threaded the sub-object-v1 chapter-ascending gate
// (isScenarioUnblocked) through selection; serial's bare `.find()` never consulted it, so
// a serial (single-lane) matrix run could dispatch a later-chapter scenario before its
// earlier-chapter sibling had passed. This pins that the shared
// evaluateUnitEligibility/selectEligibleUnits composition still honors the chapter gate
// in SERIAL mode: a chapter-2 scenario must not be offered while chapter-1 has not
// reached 'pass' (even after chapter-1 is terminal-but-failed, so it can never pass), and
// must be dispatched once chapter-1 has passed.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { defaultTask } from '../lib/run-context/workflowState.mjs'
import { defaultRun } from '../lib/run-context/runIdentity.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '..', 'lib', 'pipeline', 'runStage.mjs')
const NODE = process.execPath

// Minimal sub-object-v1 manifest: 2 chapters, 1 page each, 1 operation each. Both pages
// use layout 'auto' so the DEFAULT_GATE's freeform-layout-authoring prerequisite (a
// SEPARATE gate condition in subObjectV1.mjs) never engages — this test isolates the
// chapter-ascending ordering rule only.
const CH1 = 'c1p1-duplicate' // scenariosFromMatrix: c<chapter>p<pageMinor>-<opSlug>
const CH2 = 'c2p1-duplicate'

function matrixManifestFixture() {
  return {
    schema_version: 'sub-object-v1',
    environment: { target_location: '/Shared Reports/Task4Matrix/' },
    chapters: [
      {
        n: 1, name: 'Chapter One', kind: 'Element / Value Filter', scope: 'selector',
        pages: [{ id: '1.1', label: '1.1 Chapter One — Page', placement: 'page', layout: 'auto', objects: ['V1'], operations: ['Duplicate'] }],
      },
      {
        n: 2, name: 'Chapter Two', kind: 'Element / Value Filter', scope: 'selector',
        pages: [{ id: '2.1', label: '2.1 Chapter Two — Page', placement: 'page', layout: 'auto', objects: ['V2'], operations: ['Duplicate'] }],
      },
    ],
    objects: [
      { id: 'DB1', name: 'Task4 Matrix Dashboard', type: 'dashboard', status: 'planned', created: false },
      { id: 'V1', name: 'Chapter1 Grid', type: 'viz', chapter: 1, page: '1.1 Chapter One — Page', parent: 'DB1', status: 'planned', created: false },
      { id: 'V2', name: 'Chapter2 Grid', type: 'viz', chapter: 2, page: '2.1 Chapter Two — Page', parent: 'DB1', status: 'planned', created: false },
    ],
  }
}

function scenarioEntry(id, title, status, chapter) {
  return {
    id, title, priority: 'P1', status, steps_total: 1, steps_pass: 0,
    lessons_captured: 0, screenshots: [], chapter, layout: 'auto',
    steps: [{ action: 'noop', selector_hint: '', expected_result: 'ok', blocking: false }],
  }
}

// LEGACY_RESUME path (no test_progress.md) — task.json's own scenarios[] flow straight
// through to selection, same shape as runStageRetry.test.mjs's depends_on-parity fixture.
function setupMatrixRunDir(runDir, runId, ch1Status) {
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'decoy')
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
    url: 'https://example.com', user: 'test', project: runId, headless: true,
  }))
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(matrixManifestFixture()))

  const base = defaultTask(runId)
  const task = {
    ...base,
    status: 'in_progress',
    stages: {
      ...base.stages,
      init: { status: 'completed', started_at: null, completed_at: null },
      test_plan: { status: 'completed', started_at: null, completed_at: null },
      review: { status: 'completed', started_at: null, completed_at: null },
      execution: { status: 'in_progress', started_at: null, completed_at: null },
    },
    scenarios: [
      scenarioEntry(CH1, 'Chapter 1 — Duplicate', ch1Status, 1),
      scenarioEntry(CH2, 'Chapter 2 — Duplicate', 'pending', 2),
    ],
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/fake-st-run' }))
}

function runExecutionSerial(runDir) {
  return spawnResilient(NODE, [RUNSTAGE_PATH, 'execution', runDir], {
    env: { ...process.env, QA_BROWSER_LANES: '1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
  })
}

function dispatchedIds(stdout) {
  const match = (stdout || '').match(/SPAWN_MANIFEST: (.+)/)
  if (!match) return []
  const manifest = JSON.parse(readFileSync(match[1].trim(), 'utf8'))
  return (manifest.requests || []).map((req) => req.scenario_id ?? req.dispatch?.env?.QA_BROWSER_UNIT_ID)
}

describe('runExecution (subprocess, temp dir) — matrix chapter-gate holds in SERIAL mode (Task 4 review finding #2)', () => {
  it('never dispatches the chapter-2 scenario while chapter-1 has not passed (chapter-1 terminal-failed — can never pass)', { timeout: 45000 }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'gate-'))
    try {
      // chapter-1 already ran and FAILED — terminal, so it stops offering itself, and it
      // can never enter the chapter-gate's passedSet. Before the Task 4 fix, serial's
      // bare `.find()` never consulted isScenarioUnblocked at all, so it would have
      // dispatched chapter-2 here regardless.
      setupMatrixRunDir(runDir, 'MATRIX-GATE-BLOCKED', 'fail')
      const r = runExecutionSerial(runDir)
      expect(r.status).toBe(0)
      // Nothing eligible: chapter-1 is terminal, chapter-2 is blocked by the chapter gate.
      expect(r.stdout || '').not.toMatch(/SPAWN_MANIFEST/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('dispatches the chapter-2 scenario once chapter-1 has reached pass', { timeout: 45000 }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'gate-'))
    try {
      setupMatrixRunDir(runDir, 'MATRIX-GATE-UNBLOCKED', 'pass')
      const r = runExecutionSerial(runDir)
      expect(r.status).toBe(0)
      expect(r.stdout || '').toMatch(/SPAWN_MANIFEST/)
      const ids = dispatchedIds(r.stdout)
      expect(ids).toContain(CH2)
      expect(ids).not.toContain(CH1)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
