import { driveCiJob } from '../ci/driveCiJob.mjs'
import { driveCiRun } from '../ci/driveCiRun.mjs'
import { driveFinalize } from '../finalize/driveFinalize.mjs'

export async function driveAfterPr({
  runDir, runId, parsed, task, save, env, run, mainRoot,
}) {
  const ciJob = await driveCiJob({ runDir, runId, parsed, task, save, env })
  if (ciJob.halt) return { halt: ciJob.halt, task: ciJob.task }
  const ciRun = await driveCiRun({
    runDir, runId, task: ciJob.task, save, env,
  })
  if (ciRun.fail) return { fail: ciRun.fail, task: ciRun.task }
  return driveFinalize({
    runDir, runId, task: ciRun.task, run, mainRoot,
  })
}
