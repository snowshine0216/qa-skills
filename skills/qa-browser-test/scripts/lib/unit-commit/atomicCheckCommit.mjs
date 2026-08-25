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
  const nextJournal = appendCheckEvent(journal, {
    check_id: checkId, status, kind: checkKind, attempt, generation, evidence,
  })
  await writeJsonAtomic(journalPath, nextJournal)

  return { journal: nextJournal, unit_blocked: isUnitBlockedBySetup(nextJournal) }
}
