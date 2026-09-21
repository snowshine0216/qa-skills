import { posix } from 'node:path'

const listed = (value) => Array.isArray(value) ? value : []
const present = (value) => String(value ?? '').trim()

export function validWdioPath(path) {
  const value = present(path)
  return value.startsWith('tests/wdio/')
    && value === posix.normalize(value)
    && !value.includes('\\')
    && !value.split('/').includes('..')
}

export function isPageObjectPath(path) {
  return validWdioPath(path)
    && path.startsWith('tests/wdio/pageObjects/')
    && /\.[cm]?[jt]sx?$/.test(path)
}

function approvedOwnerPaths(evidence, contract) {
  const declared = new Map(listed(contract?.declared_changes)
    .map((change) => [change?.path, change?.action]))
  return new Set(listed(evidence?.operations)
    .filter((operation) => (
      (operation?.decision === 'extend_existing' && declared.get(operation.ownerPath) === 'modify')
      || (operation?.decision === 'new_surface' && declared.get(operation.ownerPath) === 'create')
    ))
    .map((operation) => operation.ownerPath))
}

export function validateDeclaredOwners({ evidence = {}, contract = {}, sourceFiles = {} } = {}) {
  const operations = listed(evidence.operations)
  const newOwners = new Set(listed(evidence.newPageObjectFiles))
  const selectedNew = new Set(operations
    .filter((operation) => operation?.decision === 'new_surface')
    .map((operation) => operation.ownerPath))
  const errors = []
  for (const owner of newOwners) {
    if (!isPageObjectPath(owner)) errors.push(`newPageObjectFiles contains invalid owner ${owner}`)
    const declaration = listed(contract.declared_changes)
      .find((change) => change?.path === owner)
    if (declaration?.action !== 'create') errors.push(`new page-object owner ${owner} must be a declared create`)
    if (!selectedNew.has(owner)) errors.push(`new page-object owner ${owner} needs a new_surface operation`)
    if (sourceFiles[owner]) errors.push(`new_surface owner ${owner} already exists at sourceRevision`)
  }
  for (const owner of selectedNew) {
    if (!newOwners.has(owner)) errors.push(`new_surface owner ${owner} must appear in newPageObjectFiles`)
  }
  for (const change of listed(contract.declared_changes).filter((row) => isPageObjectPath(row?.path))) {
    if (!['create', 'modify'].includes(change.action)) {
      errors.push(`page-object declaration ${change.path} must use create or modify`)
    }
    if (change.action === 'create' && !newOwners.has(change.path)) {
      errors.push(`declared page-object create ${change.path} is absent from newPageObjectFiles`)
    }
    if (change.action === 'modify') {
      const extension = operations.some((operation) => (
        operation?.decision === 'extend_existing' && operation.ownerPath === change.path
      ))
      if (!extension) errors.push(`declared page-object modify ${change.path} needs an extend_existing operation`)
      if (!sourceFiles[change.path]) errors.push(`declared page-object modify ${change.path} is absent at sourceRevision`)
    }
  }
  return errors
}

export function validateReuseChangedPaths({ evidence = {}, contract = {}, changedPaths = [] } = {}) {
  const declared = listed(contract.declared_changes)
  const allowed = new Set([
    contract.config_path,
    ...listed(contract.spec_paths),
    ...declared.filter((change) => !isPageObjectPath(change?.path)).map((change) => change?.path),
    ...approvedOwnerPaths(evidence, contract),
  ].filter(Boolean))
  const errors = listed(changedPaths)
    .filter((path) => !allowed.has(path))
    .map((path) => `changed path ${path} is not approved by the reuse decision and contract`)
  return { ok: errors.length === 0, errors }
}
