import { readExecutionHandoff, findingsPauseUnit } from '../execution-findings/resume.mjs'
import { reconstructExecutionHandoff } from '../execution-findings/reconstruction.mjs'
import { captureV3Dispositions } from './v3FindingDispositions.mjs'
import { selectV3Runnable } from './v3RunnableSelection.mjs'
import { v3FindingScenarios } from './v3FindingContext.mjs'

export async function readV3FindingsHandoff({ runDir, scenarios, runtime, manifest, now }) {
  const handoff = await readExecutionHandoff({ runDir })
  if (handoff.errors.length) return runtime.document.events.length
    ? { ...handoff, paused_unit_ids: [...new Set([...handoff.paused_unit_ids, ...scenarios.map((row) => row.id)])] }
    : handoff
  const named = v3FindingScenarios(scenarios, manifest)
  await reconstructExecutionHandoff({ runDir, scenarios: named.filter((row) => row.status !== 'out_of_scope'), mode: 'v3', now })
  await captureV3Dispositions({ runDir, scenarios: named.filter((row) => !findingsPauseUnit(handoff, row.id)), runtime, manifest, now })
  return readExecutionHandoff({ runDir })
}

export function selectV3WithFindings(scenarios, runtime, opts, events) {
  const available = scenarios.filter((row) => !findingsPauseUnit(opts.executionHandoff, row.id))
  return { ...selectV3Runnable(available, runtime, opts, events), findings_paused: available.length < scenarios.length }
}
