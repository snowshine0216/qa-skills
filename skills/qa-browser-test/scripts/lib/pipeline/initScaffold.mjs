// skills/qa-browser-test/scripts/lib/pipeline/initScaffold.mjs
// The run-dir scaffolding half of initStage.mjs's runInit: the context directory the
// QA plan and its contract sidecar land in, and the directories and files every later
// stage assumes already exist. Everything here is create-if-absent, so a resume that
// re-enters init re-runs it harmlessly.
import { cp, mkdir, readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, dirname } from 'node:path'
import { REQUIRED_LIBRARY_POLICY } from '../environment/libraryExecutionPolicy.mjs'
import { readJson, writeJson, nowIso } from '../../../../../lib/json-io.mjs'
import { debugAppend, formatDebugEntry } from '../run-context/debugLog.mjs'
import { seedRunUsageFile } from '../../../../../lib/strategy-test/usageCapture.mjs'

// Create <runDir>/context and copy the supplied QA plan into it. Returns the context
// dir so the caller does not re-derive the path. With no plan there is nothing to copy
// and nothing to look beside — the sidecar lookup below is relative to the PLAN.
export async function prepareContextDir(opts) {
  const contextDir = join(opts.runDir, 'context')
  await mkdir(contextDir, { recursive: true })
  if (opts.qaPlan) {
    const target = join(contextDir, 'qa_plan_input.md')
    if (opts.executionPolicyMode && !existsSync(target) && opts.expectedSourceSha256) {
      const offered = await readFile(opts.qaPlan)
      const offeredDigest = createHash('sha256').update(offered).digest('hex')
      if (offeredDigest !== opts.expectedSourceSha256) {
        throw Object.assign(new Error('QA_PLAN_INPUT_IMMUTABLE: offered plan differs from frozen receipt'),
          { code: 'QA_PLAN_INPUT_IMMUTABLE' })
      }
    }
    if (opts.executionPolicyMode && existsSync(target)) {
      const [offered, frozen] = await Promise.all([readFile(opts.qaPlan), readFile(target)])
      if (!offered.equals(frozen)) {
        throw Object.assign(new Error('QA_PLAN_INPUT_IMMUTABLE: opt-in source plan already frozen'),
          { code: 'QA_PLAN_INPUT_IMMUTABLE' })
      }
    } else if (!existsSync(target)) {
      await cp(opts.qaPlan, target)
    } else if (!opts.executionPolicyMode) {
      await cp(opts.qaPlan, target)
    }
    // Task 7 (coverage-contract v3): the planner writes qa_execution_contract.json
    // ATOMICALLY next to qa_plan_final.md — when it exists beside the supplied
    // plan, carry it into the run's context so the rollout gate
    // (resolveExecutionContractForRun) can consume it. Absence is the normal
    // old-plan case: legacy v1/v2 executes untouched.
    const sidecarSource = join(dirname(opts.qaPlan), 'qa_execution_contract.json')
    if (existsSync(sidecarSource)) {
      await cp(sidecarSource, join(contextDir, 'qa_execution_contract.json'))
    }
    const closureSource = join(dirname(opts.qaPlan), 'qa_clarification_closure.json')
    if (existsSync(closureSource)) {
      await cp(closureSource, join(contextDir, 'qa_clarification_closure.json'))
    }
  }
  return contextDir
}

// Pure: the environment.json every subagent reads to learn which environments, project
// and headless setting the run uses. `??` not `||` on headless, so an explicit false is
// a setting rather than an absent one.
export function buildEnvironmentData(task) {
  return {
    envs: task.envs || {},
    project: task.run_id,
    headless: task.flags?.headless ?? true,
    ...(task.envs?.library ? { library_execution_policy: REQUIRED_LIBRARY_POLICY } : {}),
  }
}

// Write environment.json and create the run-dir subtrees and usage file later stages
// write into. Takes the task AFTER seed ingestion, so a seed-derived input is what
// lands on disk.
export async function writeRunScaffold(opts, contextDir, task) {
  const previous = await readJson(join(contextDir, 'environment.json'), null)
  const { library_execution_policy: newPolicy, ...data } = buildEnvironmentData(task)
  const policy = previous === null ? newPolicy : previous.library_execution_policy
  const envData = { ...data, ...(policy ? { library_execution_policy: policy } : {}) }
  await writeJson(join(contextDir, 'environment.json'), envData)
  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'init:env', envData))

  await mkdir(join(opts.runDir, 'screenshots'), { recursive: true })
  await mkdir(join(opts.runDir, 'test-data'), { recursive: true })
  await seedRunUsageFile(opts.runDir)
}
