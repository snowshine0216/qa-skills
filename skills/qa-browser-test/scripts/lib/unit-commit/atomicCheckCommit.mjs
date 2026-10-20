import { effectiveSetupJournal } from '../progress-tracking/checkpointCredit.mjs'
import { readProgressOrNull } from '../progress-tracking/progressRead.mjs'
import { readCheckpointAttemptAuthority, checkpointEventProvenance } from './checkpointAttemptAuthority.mjs'
import { mkdir } from 'node:fs/promises'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import {
  objectContainerDir, scenarioContainerDir, unitCheckJournalPath,
} from './unitContainer.mjs'
import { appendCheckEvent, isUnitBlockedBySetup } from '../coverage-contract/checkJournal.mjs'
import { assertRunV2Manifest } from './runV2Guard.mjs'
import { assertAttemptOwnsLatestStart } from './unitLifecycleOwnership.mjs'

const unitContainerDir = (runDir, kind, unitId) => kind === 'object'
  ? objectContainerDir(runDir, unitId)
  : scenarioContainerDir(runDir, unitId)

export async function commitCheckLocked({
  runDir, kind, unitId, checkId, status, checkKind, attempt, generation, evidence,
}) {
  await assertAttemptOwnsLatestStart({ runDir, kind, unitId, attempt })
  await assertRunV2Manifest(runDir, { unitId })

  const containerDir = unitContainerDir(runDir, kind, unitId)
  await mkdir(containerDir, { recursive: true })
  const journalPath = unitCheckJournalPath(containerDir)
  const journal = await readJson(journalPath, [])
  const authority = await readCheckpointAttemptAuthority({ runDir, kind, unitId, attempt, generation })
  const provenance = checkpointEventProvenance(authority, checkId)
  const nextJournal = appendCheckEvent(journal, {
    check_id: checkId, status, kind: checkKind, attempt, generation, evidence,
    ...(provenance ? { presentation_provenance: provenance } : {}),
  })
  const current = authority || journal.some((event) => event.presentation_provenance) ? await readProgressOrNull(runDir) : null
  const effectiveJournal = effectiveSetupJournal(nextJournal, current?.coverageManifest, current ?? {})
  await writeJsonAtomic(journalPath, nextJournal)

  return { journal: nextJournal, unit_blocked: isUnitBlockedBySetup(effectiveJournal) }
}
