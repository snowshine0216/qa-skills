// I/O: ci_job halt site. Stamp first-wins only after must-match.
import { readJson } from '../../../../../lib/json-io.mjs'
import { applyFirstWins } from '../cli/firstWins.mjs'
import { contractPath } from '../contract/paths.mjs'
import { ciJobHaltMarkdown, formatCiJobHalt } from '../halt/ciJobHalt.mjs'
import { writeCiJobHalt } from '../halt/writeHalt.mjs'
import { haltOpen } from '../pipeline/driveStages.mjs'
import { completeStageIfNeeded } from '../pipeline/stageLifecycle.mjs'
import { ciHaltIdentity } from './ciIdentity.mjs'
import { confirmCiJob } from './confirmCiJob.mjs'

export async function driveCiJob({ runDir, runId, parsed, task, save, env }) {
  const contract = await readJson(contractPath(runDir), null)
  const confirmed = await confirmCiJob({
    task, ciJob: parsed.ciJob, env, runDir, contract,
  })
  if (confirmed.status === 'complete') return { task }
  if (confirmed.status === 'valid') {
    const stamped = applyFirstWins(task, { ci_job: confirmed.name })
    const finished = await completeStageIfNeeded({
      runDir, runId, stage: 'ci_job', task: stamped,
    })
    await save(finished.task)
    return { task: finished.task }
  }
  const identity = ciHaltIdentity(contract)
  const haltText = formatCiJobHalt({
    feature: parsed.feature,
    runId,
    ciJob: parsed.ciJob || task.ci_job,
    errors: confirmed.errors,
    identity,
  })
  const halted = await haltOpen({
    runDir, runId, stage: 'ci_job', task, haltText,
    write: () => writeCiJobHalt(runDir, ciJobHaltMarkdown(haltText, identity)),
  })
  await save(halted.task)
  return { task: halted.task, halt: halted.haltText }
}
