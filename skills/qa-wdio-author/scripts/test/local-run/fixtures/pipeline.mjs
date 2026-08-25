import { copyFileSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { COST_EVENTS_FILENAME } from '../../../../../../lib/run-trace/reportIo.mjs'
import { runSkill } from '../../../lib/pipeline/runDriver.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const PLAN_FIXTURES = join(HERE, '..', '..', 'inputs', 'fixtures')
export const BIND_FIXTURE = join(HERE, '..', '..', 'bind', 'fixtures', 'valid-bind-map.json')

export function copyPlan(dir) {
  const dest = join(dir, 'qa_plan_final.md')
  copyFileSync(join(PLAN_FIXTURES, 'qa_plan_with_scenario-26.md'), dest)
  return dest
}

export function throughBindArgv(mainRoot, bindMap = BIND_FIXTURE) {
  return [
    'BCED-5250',
    '--qa-plan', copyPlan(mainRoot),
    '--automation-user', 'eligible',
    '--ineligible-user', 'hidden',
    '--bind-map', bindMap,
  ]
}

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

export async function haltThenApprove({ mainRoot, origin, stubs, extraEnv = {} }) {
  const env = stage5Env({ mainRoot, origin, stubs, extra: extraEnv })
  const first = await runSkill({ argv: throughBindArgv(mainRoot), env })
  const second = await runSkill({
    argv: ['BCED-5250', '--resume', '--run-id', first.runId, '--approve-plan'],
    env,
  })
  return { first, second, env }
}

export async function materializeResume({ runId, env, extraArgv = [] }) {
  return runSkill({
    argv: ['BCED-5250', '--resume', '--run-id', runId, ...extraArgv],
    env: { ...env, TEST_SPAWN_OUTPUT_MODE: 'materialize' },
  })
}
