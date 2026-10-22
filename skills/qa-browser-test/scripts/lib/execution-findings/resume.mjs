import { failureMatchesUnit, findingMatchesUnit, unitFingerprint } from './unitIdentity.mjs'
import { redactValue, runtimeSecrets } from './redaction.mjs'
import { existsSync } from 'node:fs'
import { knownUnavailableStore } from './unavailableStore.mjs'
import { buildFindingIndex } from './presentation.mjs'
import { withNamedRunLock } from '../unit-commit/commitLock.mjs'
import { repairExecutionFindings } from './storage.mjs'
import { clearReadFailures, pauseCapture, readCaptureFailures } from './failures.mjs'

async function repairHandoff(runDir) {
  const handoff = await knownUnavailableStore(runDir) ?? await repairExecutionFindings(runDir)
  if (handoff.errors.length) return handoff
  await clearReadFailures(runDir)
  return { ...handoff, failures: readCaptureFailures(runDir) }
}

export async function readExecutionHandoff({ runDir, unitId, now = new Date().toISOString() }) {
  if (!existsSync(runDir)) return { ...buildFindingIndex([]), errors: [], failures: [], paused_unit_ids: [] }
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const handoff = await withNamedRunLock(runDir, '.execution-findings.lock', () => repairHandoff(runDir),
        { timeoutMs: 1500, preserveLiveOwner: true })
      return { ...handoff, paused_unit_ids: handoff.paused_unit_ids ?? handoff.failures.filter((row) => row.paused).map((row) => row.unit_id) }
    } catch (error) {
      if (error.message === 'FINDING_REFERENCE') throw error
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 50))
    }
  }
  return pauseCapture({ runDir, unitId: redactValue(unitId, runtimeSecrets({ runDir })),
    unitIdentity: unitFingerprint(unitId), now, operation: 'read' })
}
export const findingsForUnit = (handoff, unitId) => (handoff?.records ?? []).filter((record) =>
  findingMatchesUnit(record, unitId))
export const findingsPauseUnit = (handoff, unitId) => (handoff?.failures ?? []).some((row) => row.paused && failureMatchesUnit(row, unitId))
  || (handoff?.paused_unit_ids ?? []).some((id) =>
  id === unitId || id === 'Unavailable' || id === '*')

export async function readExecutorHandoff({ runDir, selected }) {
  const handoff = await readExecutionHandoff({ runDir })
  if (selected.some((row) => findingsPauseUnit(handoff, row.id))) throw new Error('EXECUTION_FINDINGS_CAPTURE_PAUSED')
  return handoff
}
