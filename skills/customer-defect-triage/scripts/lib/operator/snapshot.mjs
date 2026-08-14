import { bindApprovedDirectory } from './approval.mjs'
import { findOperator } from './directory.mjs'

export const operatorAttributionCopy = (snapshot) =>
  `Recorded operator: ${snapshot.displayName} (self-selected; unauthenticated)`

export const freezeOperatorSnapshot = ({
  directory, approval, directoryBytes, accountId, directoryVersion, displayName,
}) => {
  if (displayName != null) throw new Error('Browser-supplied display names are rejected')
  const bound = bindApprovedDirectory({ directory, approval, directoryBytes })
  if (directoryVersion != null && directoryVersion !== bound.directory.version) {
    throw new Error('Operator-directory version is stale')
  }
  const row = findOperator(bound.directory, accountId)
  if (!row) throw new Error('Unknown recorded operator')
  if (!row.enabled) throw new Error('Disabled recorded operator')
  return Object.freeze({
    accountId: row.accountId,
    displayName: row.displayName,
    directoryVersion: bound.directory.version,
    source: 'self_selected',
    verified: false,
  })
}

const requireRecord = (store, commandId) => {
  const record = store?.[commandId]
  if (!record) throw new Error('Operator command not found')
  return record
}

export const startOperatorCommand = (store, input) => {
  const record = Object.freeze({
    commandId: input.commandId,
    snapshot: freezeOperatorSnapshot(input),
    repair: null,
  })
  return Object.freeze({ store: Object.freeze({ ...store, [input.commandId]: record }), record })
}

export const resumeOperatorCommand = (store, { commandId, accountId, displayName }) => {
  if (displayName != null) throw new Error('Browser-supplied display names are rejected')
  const record = requireRecord(store, commandId)
  if (accountId != null && accountId !== record.snapshot.accountId) {
    throw new Error('Same-command operator substitution is rejected')
  }
  return Object.freeze({ store, record })
}

export const repairOperatorCommand = (store, input) => {
  const current = requireRecord(store, input.commandId)
  const record = Object.freeze({ ...current, repair: freezeOperatorSnapshot(input) })
  return Object.freeze({ store: Object.freeze({ ...store, [input.commandId]: record }), record })
}
