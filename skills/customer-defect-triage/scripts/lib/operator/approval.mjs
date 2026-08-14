import { sha256 } from '../sha256.mjs'
import { PRODUCTION_APPROVER } from '../stageTrust/contract.mjs'
import { ALLOWED_ROLES, DIRECTORY_PATH, validateOperatorDirectory } from './directory.mjs'

const unique = (items) => Array.isArray(items) && items.length > 0 && new Set(items).size === items.length

const enabledIds = (directory) => directory.operators
  .filter((row) => row.enabled)
  .map((row) => row.accountId)

const loadedDirectory = (directory) => (directory?.version && Array.isArray(directory.operators)
  ? directory
  : validateOperatorDirectory(directory))

export const bindApprovedDirectory = ({ directory, approval, directoryBytes }) => {
  const loaded = loadedDirectory(directory)
  if (approval == null) throw new Error('Operator-directory approval is missing')
  if (approval.decision !== 'approved' || approval.reviewedBy !== PRODUCTION_APPROVER) {
    throw new Error('Operator-directory approval is unapproved')
  }
  if (approval.directoryVersion !== loaded.version
    || (directoryBytes != null && approval.directorySha256 !== sha256(directoryBytes))) {
    throw new Error('Operator-directory approval is stale')
  }
  if (!unique(approval.enabledAccountIds) || !unique(approval.allowedRoles)) {
    throw new Error('Operator-directory approval is ambiguous')
  }
  return Object.freeze({ directory: loaded, approval })
}

export const buildOperatorApproval = ({
  directory, directoryBytes, candidateCommit, candidateTree, approvedAt,
}) => {
  const loaded = loadedDirectory(directory)
  return Object.freeze({
    schemaVersion: 'customer-defect-triage/operator-directory-approval/v1',
    candidateCommit,
    candidateTree,
    decision: 'approved',
    directoryPath: DIRECTORY_PATH,
    directoryVersion: loaded.version,
    directorySha256: sha256(directoryBytes),
    enabledAccountIds: enabledIds(loaded),
    allowedRoles: [...ALLOWED_ROLES],
    reviewedBy: PRODUCTION_APPROVER,
    approvedAt,
  })
}
