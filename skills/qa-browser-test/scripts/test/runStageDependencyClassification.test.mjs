/**
 * Integration tests for the dependency_classification stage in runStage.mjs.
 *
 * Tests cover all 4 dependency types:
 *   TC-int-1: no deps → dependency_report.json type='none'
 *   TC-int-2: objects detected + no config → needs_user_input.json exists
 *   TC-int-3: objects detected + config supplied → dependency_report.json type='objects_only'
 *   TC-int-4: files + objects → type='files_and_objects'
 *   TC-int-5: resume after needs_user_input.json with --platform-config
 *   TC-int-6: test_plan resume with only test_plan.json (no test_plan.md)
 *
 * Isolation strategy:
 *   - Each test uses mkdtempSync temp dir (cleaned up in finally blocks)
 *   - Tests drive runStage.mjs via spawnSync (subprocess tests)
 *   - vi.mock is NOT used — mocks do not cross process boundaries
 */

import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '../lib/runStage.mjs')
const NODE = process.execPath

// Helper: set up a runDir with prerequisite_analysis completed
function setupRunDir(qaPlanContent, prerequisites = []) {
  const runDir = mkdtempSync(join(tmpdir(), 'dep-class-test-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })

  // Write QA plan
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), qaPlanContent)

  // Write environment.json
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
    url: 'https://test.example.com/Library/',
    user: 'mstr1',
    project: 'Tutorial',
  }))

  // Write prerequisites.json (output of prerequisite_analysis stage)
  const inventory = {
    standalone: prerequisites.filter(p => p.prereq_kind === 'standalone'),
    platform: prerequisites.filter(p => p.prereq_kind === 'platform'),
    summary: {
      total: prerequisites.length,
      ready: prerequisites.filter(p => p.ready).length,
      pending: prerequisites.filter(p => !p.ready).length,
    },
  }
  writeFileSync(join(runDir, 'prerequisites.json'), JSON.stringify({ prerequisites, inventory }))

  // Write task.json with prerequisite_analysis completed
  const task = {
    run_id: 'TEST-001',
    qa_plan_path: join(runDir, 'context', 'qa_plan_input.md'),
    env_url: 'https://test.example.com/Library/',
    user: 'mstr1',
    status: 'in_progress',
    flags: { create_objects: false, headless: true },
    stages: {
      init: { status: 'completed', started_at: '2026-01-01T00:00:00Z', completed_at: '2026-01-01T00:00:01Z' },
      prerequisite_analysis: { status: 'completed', started_at: '2026-01-01T00:00:01Z', completed_at: '2026-01-01T00:00:02Z' },
      dependency_classification: { status: 'pending', started_at: null, completed_at: null },
      test_plan: { status: 'pending', started_at: null, completed_at: null },
      review: { status: 'pending', started_at: null, completed_at: null },
      object_creation: { status: 'pending', started_at: null, completed_at: null },
      execution: { status: 'pending', started_at: null, completed_at: null },
      learning: { status: 'pending', started_at: null, completed_at: null },
    },
    review_iteration: 0,
    prerequisites,
    scenarios: [],
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))

  // Write run.json
  const run = {
    run_id: 'TEST-001',
    started_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    init_completed_at: '2026-01-01T00:00:01Z',
    prerequisite_analysis_completed_at: '2026-01-01T00:00:02Z',
    dependency_classification_completed_at: null,
    test_plan_completed_at: null,
    review_completed_at: null,
    object_creation_completed_at: null,
    execution_completed_at: null,
    learning_completed_at: null,
    spawn_history: [],
    summary: null,
  }
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))

  return runDir
}

describe('runStage — dependency_classification', () => {
  it('TC-int-1: classifies as "none" when QA plan has no deps', () => {
    const qaPlan = `# Feature QA Plan
- EndToEnd
    - Basic Functionality
        - Click the login button <P1>
            - Navigate to the home page
                - Verify the welcome message is displayed
`
    const runDir = setupRunDir(qaPlan)
    try {
      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'dependency_classification', runDir], {
        env: { ...process.env, RUN_ID: 'TEST-001' },
        timeout: 15000,
      })
      expect(result.status).toBe(0)

      // dependency_report.json should exist with type 'none'
      const report = JSON.parse(readFileSync(join(runDir, 'dependency_report.json'), 'utf8'))
      expect(report.dependency_type).toBe('none')
      expect(report.detected_platform_objects).toEqual([])

      // task.json should have object_creation skipped
      const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(task.stages.object_creation.status).toBe('skipped')
      expect(task.stages.dependency_classification.status).toBe('completed')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('TC-int-2: halts with needs_user_input.json when objects detected + no config', () => {
    // QA plan format: Level 0=Category, Level 1=Subcategory, Level 2=Scenario, Level 3=Step
    const qaPlan = `# Feature QA Plan
- EndToEnd
    - Dashboard Testing
        - Verify import button on prompted dossier <P1>
            - Open the prompted dossier with category filter
                - Verify the prompt panel appears
`
    const runDir = setupRunDir(qaPlan)
    try {
      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'dependency_classification', runDir], {
        env: { ...process.env, RUN_ID: 'TEST-001' },
        timeout: 15000,
      })
      expect(result.status).toBe(0)

      // needs_user_input.json should exist
      expect(existsSync(join(runDir, 'needs_user_input.json'))).toBe(true)

      // Stage should remain in_progress (not completed) — waiting for user config
      const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(task.stages.dependency_classification.status).toBe('in_progress')

      // dependency_report.json should have objects detected and halted flag
      const report = JSON.parse(readFileSync(join(runDir, 'dependency_report.json'), 'utf8'))
      expect(report.dependency_type).toBe('objects_only')
      expect(report.detected_platform_objects.length).toBeGreaterThan(0)
      expect(report.halted).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('TC-int-3: classifies as "objects_only" when config supplied', () => {
    const qaPlan = `# Feature QA Plan
- EndToEnd
    - Report Testing
        - Verify prompted report loads data <P1>
            - Run the prompted report
                - Verify data is displayed
`
    const runDir = setupRunDir(qaPlan)
    try {
      // Write platform config
      const configPath = join(runDir, 'platform_config.json')
      writeFileSync(configPath, JSON.stringify([{
        object_type: 'report',
        object_name: 'QA-Import-Report',
        prereq_kind: 'platform',
        creation_steps: 'Create report using prompted filter',
        save_location: 'Shared Reports/TEST-001',
        platform_info: { env_url: 'https://test.example.com', account: 'mstr1', path: 'Shared Reports/TEST-001' },
      }]))

      const result = spawnSync(NODE, [
        RUNSTAGE_PATH, 'dependency_classification', runDir,
        '--platform-config', configPath,
      ], {
        env: { ...process.env, RUN_ID: 'TEST-001' },
        timeout: 15000,
      })
      expect(result.status).toBe(0)

      // No needs_user_input.json (config was supplied)
      expect(existsSync(join(runDir, 'needs_user_input.json'))).toBe(false)

      // dependency_report.json with type 'objects_only'
      const report = JSON.parse(readFileSync(join(runDir, 'dependency_report.json'), 'utf8'))
      expect(report.dependency_type).toBe('objects_only')

      // object_creation should NOT be skipped
      const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(task.stages.object_creation.status).toBe('pending')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('TC-int-4: classifies as "files_and_objects" when both exist', () => {
    const qaPlan = `# Feature QA Plan
- EndToEnd
    - Import Testing
        - Verify import with prompted dossier <P1>
            - Open the prompted dossier
                - Import the test file
`
    // Include a file prerequisite
    const filePrereq = {
      object_type: 'test_data_file',
      object_name: 'test_values.txt',
      prereq_kind: 'standalone',
      file_extension: '.txt',
      description: 'Test values file',
      ready: true,
      platform_info: null,
    }
    const runDir = setupRunDir(qaPlan, [filePrereq])
    try {
      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'dependency_classification', runDir], {
        env: { ...process.env, RUN_ID: 'TEST-001' },
        timeout: 15000,
      })
      expect(result.status).toBe(0)

      const report = JSON.parse(readFileSync(join(runDir, 'dependency_report.json'), 'utf8'))
      expect(report.dependency_type).toBe('files_and_objects')

      // object_creation should NOT be skipped (objects needed)
      const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(task.stages.object_creation.status).toBe('pending')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('TC-int-5: resumes after needs_user_input.json with --platform-config', () => {
    const qaPlan = `# Feature QA Plan
- EndToEnd
    - Dashboard Testing
        - Verify dashboard creation <P1>
            - Create a dashboard with test data
`
    const runDir = setupRunDir(qaPlan)
    try {
      // First run: creates needs_user_input.json, stage stays in_progress
      spawnSync(NODE, [RUNSTAGE_PATH, 'dependency_classification', runDir], {
        env: { ...process.env, RUN_ID: 'TEST-001' },
        timeout: 15000,
      })
      expect(existsSync(join(runDir, 'needs_user_input.json'))).toBe(true)

      // Verify stage is in_progress (not completed) — no manual reset needed
      const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(task.stages.dependency_classification.status).toBe('in_progress')

      // Write platform config
      const configPath = join(runDir, 'platform_config.json')
      writeFileSync(configPath, JSON.stringify([{
        object_type: 'dashboard',
        object_name: 'QA-Test-Dashboard',
        prereq_kind: 'platform',
        creation_steps: 'Create dashboard',
        save_location: 'Shared Reports/TEST-001',
      }]))

      // Second run: with config
      const result = spawnSync(NODE, [
        RUNSTAGE_PATH, 'dependency_classification', runDir,
        '--platform-config', configPath,
      ], {
        env: { ...process.env, RUN_ID: 'TEST-001' },
        timeout: 15000,
      })
      expect(result.status).toBe(0)

      // needs_user_input.json should be deleted
      expect(existsSync(join(runDir, 'needs_user_input.json'))).toBe(false)

      // Stage should be completed
      const updatedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(updatedTask.stages.dependency_classification.status).toBe('completed')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('TC-int-6: test_plan resume marks completed when only test_plan.json exists (no .md)', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'dep-class-test-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), '# QA Plan\n')
      writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ url: '', user: '', project: '' }))

      // Write ONLY test_plan.json (no test_plan.md)
      writeFileSync(join(runDir, 'test_plan.json'), JSON.stringify([{ id: 'scenario-01', title: 'Test' }]))

      // Set test_plan stage to in_progress (simulating a resume)
      const task = {
        run_id: 'TEST-002',
        status: 'in_progress',
        flags: { create_objects: false, headless: true },
        stages: {
          init: { status: 'completed' },
          prerequisite_analysis: { status: 'completed' },
          dependency_classification: { status: 'completed' },
          test_plan: { status: 'in_progress', started_at: '2026-01-01T00:00:00Z', completed_at: null },
          review: { status: 'pending' },
          object_creation: { status: 'pending' },
          execution: { status: 'pending' },
          learning: { status: 'pending' },
        },
        review_iteration: 0,
        prerequisites: [],
        scenarios: [],
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      }
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))

      const run = {
        run_id: 'TEST-002',
        started_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        spawn_history: [{ stage: 'test_plan', subagent: 'qa-test-planner', status: 'pending' }],
      }
      writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))

      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'test_plan', runDir], {
        env: { ...process.env, RUN_ID: 'TEST-002' },
        timeout: 15000,
      })
      expect(result.status).toBe(0)

      // Stage should be completed (even without test_plan.md)
      const updatedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(updatedTask.stages.test_plan.status).toBe('completed')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
