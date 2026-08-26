import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { COST_EVENTS_FILENAME } from '../../../../../../lib/run-trace/reportIo.mjs'
import { writeJsonAtomic } from '../../../../../../lib/json-io.mjs'
import { cloneJson } from '../../contract/loadFixture.mjs'
import { contractPath } from '../../../lib/contract/paths.mjs'
import { defaultTask, saveState } from '../../../lib/pipeline/runState.mjs'
import { GENERIC_V2_STAGE_ORDER } from '../../../lib/pipeline/stagePipeline.mjs'

export function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

export function readJsonl(path) {
  return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

export function lifecycle(runDir) {
  return readJsonl(join(runDir, COST_EVENTS_FILENAME))
    .filter((event) => event.kind === 'start' || event.kind === 'end')
    .map((event) => `${event.stage}:${event.kind}${event.lifecycle ? `:${event.lifecycle}` : ''}`)
}

function stagesThrough(task, lastStage) {
  const last = GENERIC_V2_STAGE_ORDER.indexOf(lastStage)
  return Object.fromEntries(
    GENERIC_V2_STAGE_ORDER.map((stage, index) => {
      const current = task.stages[stage]
      const status = index <= last ? 'completed' : current.status
      return [stage, { ...current, status }]
    }),
  )
}

export async function authorClosed({
  runDir,
  feature = 'BCIN-9122',
  runId,
  contract,
  envUrl,
  env,
  automationUser,
  roleEnv = {},
} = {}) {
  await writeJsonAtomic(contractPath(runDir), cloneJson(contract))
  const base = defaultTask(feature, {
    env,
    envUrl,
    passwordEnv: roleEnv,
  }, { runId: runId || feature })
  const task = {
    ...base,
    automation_user: automationUser,
    env_url: envUrl,
    role_env: { ...roleEnv },
    stages: stagesThrough(base, 'author'),
  }
  await saveState(runDir, {
    task,
    run: { run_id: task.run_id, feature, finalized_at: null },
  })
  return { task }
}

export function stage5Env({ mainRoot, origin, stubs, extra = {} }) {
  return {
    ...process.env,
    QA_SKILLS_MAIN_ROOT: mainRoot,
    WEB_DOSSIER_ROOT: origin.originRoot,
    QA_WDIO_WORKTREE: origin.worktreePath,
    TEST_SPAWN_OUTPUT_MODE: '',
    QA_WDIO_RUNNER: stubs.wdio,
    QA_WDIO_RUNNER_SPY: stubs.wdioSpy,
    QA_WDIO_GIT: stubs.git,
    QA_WDIO_GIT_SPY: stubs.gitSpy,
    QA_WDIO_GH: stubs.gh,
    QA_WDIO_GH_SPY: stubs.ghSpy,
    QA_WDIO_GH_LIST: 'empty',
    ...(stubs.jenkins
      ? { QA_WDIO_JENKINS: stubs.jenkins, QA_WDIO_JENKINS_SPY: stubs.jenkinsSpy }
      : {}),
    ...extra,
  }
}
