import { canAutoAccept } from '../review/authorization.mjs'
import { commitMigrationAction } from './events.mjs'
import { readCurrent } from '../refresh/pointer.mjs'

export async function rollback({ outputRoot, toSnapshotId, authorization = null, now } = {}) {
  const current = await readCurrent(outputRoot)
  const result = await commitMigrationAction({
    outputRoot,
    action: 'rollback',
    fromSnapshotId: current?.snapshotId ?? null,
    toSnapshotId,
    at: now,
  })
  return {
    ...result,
    canAutoAccept: canAutoAccept({ auth: authorization }),
    authorization,
    certifiedAutomaticGroups: [],
  }
}
