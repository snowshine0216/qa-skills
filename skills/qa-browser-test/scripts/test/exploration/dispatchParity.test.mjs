import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { v3DispatchEntries } from '../../lib/coverage-contract/v3DispatchEntries.mjs'
import { buildExecutionRequests } from '../../lib/scenario-execution/executionRequests.mjs'
import { SESSION_OWNER_DIR } from '../../lib/browser-session/sessionOwnerDir.mjs'
import {
  PUBLIC_CAPTURE, PUBLIC_INVARIANTS_DOC, PUBLIC_INVARIANT_TEXT, seedPublicDispatchRun,
} from './dispatchParityFixture.mjs'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const runStagePath = resolve(scriptDir, '../../lib/pipeline/runStage.mjs')

const strategyTestRunDir = '/tmp/strategy-run'
const environment = { url: 'https://library.test', headless: true }
const scenario = {
  id: 'scenario-01',
  title: 'Copy a group',
  priority: 'P1',
  mode: 'authoring',
  operation: 'Copy Group',
  steps: [{ action: 'Copy the group', expected_result: 'The group is copied' }],
}
const invariantsDoc = PUBLIC_INVARIANTS_DOC
const frozenV3Manifest = { coverage_contract_version: 3, checks: [] }

const run = {
  run_id: 'PARITY-1',
  strategy_test_run_dir: strategyTestRunDir,
  capture: { c3Enabled: true, cliVersion: '0.1.8' },
  probes: { c2Enabled: true, reason: 'operator opt-in' },
}

const expectedPromptSections = [
  'C1 — Invariant assertions',
  'C2 — Simple adversarial probes',
  'C3 — Error-channel capture',
]

const publicDispatch = (runDir) => spawnResilient(
  process.execPath,
  [runStagePath, 'execution', runDir],
  {
    env: {
      ...process.env,
      QA_BROWSER_PARALLEL: 'false',
      QA_LIBRARY_DEFAULT_USER: 'parity-user',
      QA_LIBRARY_DEFAULT_PASS: 'parity-pass',
      QA_EXECUTION_CONTRACT_MODE: 'enforce',
      RUN_ID: 'PARITY-PUBLIC',
    },
    encoding: 'utf8',
    timeout: NODE_TIMEOUT_MS,
  },
)

const promptFromDispatch = (result) => {
  const manifestPath = result.stdout.match(/SPAWN_MANIFEST: (.+)/)?.[1]?.trim()
  expect(manifestPath).toBeTruthy()
  return JSON.parse(readFileSync(manifestPath, 'utf8')).requests[0].dispatch.args.task
}

describe('classic/v3 exploratory prompt parity', () => {
  const runDirs = []
  afterEach(() => runDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))

  it('preserves exploratory options through classic and v3 dispatch prompts', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'dp-'))
    runDirs.push(runDir)
    const common = {
      runDir,
      envInfo: environment,
      invariantsDoc,
      coverageManifest: frozenV3Manifest,
    }
    const classic = await buildExecutionRequests({ run }, {
      ...common,
      selected: [scenario],
      generationFor: () => 1,
      parallel: false,
      events: [],
    })
    const [v3] = v3DispatchEntries(
      [scenario], environment, run, common, [], null,
    )

    expect(v3.promptOpts).toEqual(classic.entries[0].promptOpts)
    for (const section of expectedPromptSections) {
      expect(classic.entries[0].prompt).toContain(section)
      expect(v3.prompt).toContain(section)
    }
    expect(classic.entries[0].prompt.match(/"behavioral_candidates":/g)).toHaveLength(1)
    expect(v3.prompt.match(/"behavioral_candidates":/g)).toHaveLength(1)
    expect(classic.entries[0].prompt.match(/"defect_candidates":/g)).toHaveLength(1)
    expect(v3.prompt.match(/"defect_candidates":/g)).toHaveLength(1)
  })

  it('keeps v2 and v3 behavioral output contracts aligned', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'dp-v2-'))
    runDirs.push(runDir)
    const v2 = { ...scenario, steps: undefined,
      setup_steps: [{ action: 'Open the dossier' }],
      checks: [{ check_id: 'check-1', expected_result: 'The group is copied' }] }
    const common = { runDir, envInfo: environment, invariantsDoc,
      coverageManifest: frozenV3Manifest }
    const classic = await buildExecutionRequests({ run }, { ...common, selected: [v2],
      generationFor: () => 1, parallel: false, events: [] })
    const [v3] = v3DispatchEntries([v2], environment, run, common, [], null)
    expect(v3.promptOpts).toEqual(classic.entries[0].promptOpts)
    for (const prompt of [classic.entries[0].prompt, v3.prompt]) {
      expect(prompt.match(/"behavioral_candidates":/g)).toHaveLength(1)
      expect(prompt.match(/report-only landing zone/g)).toHaveLength(1)
    }
  })

  it('carries the persisted unsupported C2 reason without enabling a probe', () => {
    const disabledRun = {
      ...run,
      probes: { c2Enabled: false, reason: 'C2 is unsupported by this run capability' },
    }
    const [entry] = v3DispatchEntries([scenario], environment, disabledRun, {
      runDir: '/tmp/dpd',
      invariantsDoc,
      coverageManifest: frozenV3Manifest,
    }, [], null)

    expect(entry.promptOpts.c2Probes).toMatchObject({
      undoRedo: false,
      residualSweep: false,
      configDialog: false,
      disabledReason: 'C2 is unsupported by this run capability',
    })
    expect(entry.prompt).toContain('C2 is unsupported by this run capability')
    expect(entry.prompt).toContain('C2 — Simple adversarial probes (disabled)')
    expect(entry.prompt).not.toContain('C2 — Simple adversarial probes (run after')
  })

  it.each(['classic', 'v3'])('public runStage %s dispatch preserves prompt inputs on restart', (version) => {
    const runDir = mkdtempSync(join(tmpdir(), version === 'v3' ? 'pv3-' : 'pcl-'))
    runDirs.push(runDir)
    const { unitId } = seedPublicDispatchRun(runDir, version)
    try {
      const first = publicDispatch(runDir)
      expect(first.status, first.stderr).toBe(0)
      const firstPrompt = promptFromDispatch(first)
      expect(firstPrompt).toContain(PUBLIC_INVARIANT_TEXT)
      expect(firstPrompt).toContain('C2 — Simple adversarial probes (run after')
      expect(firstPrompt).toContain('C3 — Error-channel capture')

      const restarted = publicDispatch(runDir)
      expect(restarted.status, restarted.stderr).toBe(0)
      expect(promptFromDispatch(restarted)).toBe(firstPrompt)
      expect(JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8')).capture)
        .toEqual(PUBLIC_CAPTURE)
    } finally {
      rmSync(join(SESSION_OWNER_DIR, '.playwright-cli', unitId), { recursive: true, force: true })
    }
  }, 85000)

  it.each([
    ['missing probes', undefined],
    ['empty probes', {}],
    ['missing enablement', { reason: 'persisted capability record is partial' }],
    ['disabled without a reason', { c2Enabled: false }],
  ])('gives %s an explicit C2 disabled reason', (_, probes) => {
    const [entry] = v3DispatchEntries([scenario], environment, {
      ...run,
      probes,
    }, {
      runDir: '/tmp/dpr',
      invariantsDoc,
      coverageManifest: frozenV3Manifest,
    }, [], null)

    expect(entry.promptOpts.c2Probes.disabledReason).toEqual(expect.stringMatching(/\S/))
    expect(entry.prompt).toContain('C2 — Simple adversarial probes (disabled)')
    expect(entry.prompt).toContain(entry.promptOpts.c2Probes.disabledReason)
  })
})
