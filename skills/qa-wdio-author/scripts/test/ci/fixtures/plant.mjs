import { join } from 'node:path'
import { saveState } from '../../../lib/pipeline/runState.mjs'
import { authorClosed, readJson } from '../../local-run/fixtures/pipeline.mjs'
import { localRunSuites } from '../../local-run/fixtures/suites.mjs'

export const FEATURE = 'BCIN-9122'

export function spyCommand(entries, command) {
  return entries.filter((entry) => entry.argv.includes(command))
}

export function stampPrClosed(task) {
  return {
    ...task,
    stages: {
      ...task.stages,
      local_run: { ...task.stages.local_run, status: 'completed' },
      pr: { ...task.stages.pr, status: 'completed' },
    },
  }
}

export async function plantPrClosed(runDir) {
  const { sqlView } = localRunSuites()
  const planted = await authorClosed({
    runDir,
    feature: FEATURE,
    contract: sqlView.contract,
    envUrl: sqlView.baseUrl,
    env: 'pq2sm',
    automationUser: sqlView.username,
  })
  const task = stampPrClosed(planted.task)
  const run = readJson(join(runDir, 'run.json'))
  await saveState(runDir, { task, run })
  return { sqlView, task, run }
}

export function saveTask(runDir) {
  return (task) => saveState(runDir, { task, run: readJson(join(runDir, 'run.json')) })
}

export function jenkinsEnv(stubs, extra = {}) {
  return {
    ...process.env,
    VITEST: 'true',
    QA_WDIO_JENKINS: stubs.jenkins,
    QA_WDIO_JENKINS_SPY: stubs.jenkinsSpy,
    ...extra,
  }
}
