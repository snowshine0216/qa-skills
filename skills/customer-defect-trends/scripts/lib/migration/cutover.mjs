import { canAutoAccept } from '../review/authorization.mjs'
import { commitMigrationAction } from './events.mjs'

const emptyAutomation = (authorization) => ({
  canAutoAccept: canAutoAccept({ auth: authorization }),
  authorization,
  certifiedAutomaticGroups: [],
})

export async function cutover({
  outputRoot,
  fromSnapshotId,
  toSnapshotId,
  authorization = null,
  now,
} = {}) {
  const result = await commitMigrationAction({
    outputRoot,
    action: 'cutover',
    fromSnapshotId,
    toSnapshotId,
    at: now,
  })
  return { ...result, ...emptyAutomation(authorization) }
}
