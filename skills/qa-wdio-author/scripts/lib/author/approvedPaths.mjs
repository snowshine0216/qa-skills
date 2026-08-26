import { posix } from 'node:path'

function listed(value) {
  return Array.isArray(value) ? value : []
}

function unique(values) {
  return [...new Set(values.filter((value) => String(value ?? '').trim() !== ''))]
}

export function approvedPathAllowlist(contract = {}) {
  const declared = listed(contract.declared_changes).map((change) => change?.path)
  return unique([
    contract.config_path,
    ...listed(contract.spec_paths),
    ...declared,
  ])
}

export function requiredExistingPaths(contract = {}) {
  const declared = listed(contract.declared_changes)
    .filter((change) => change?.action !== 'delete')
    .map((change) => change?.path)
  return unique([
    contract.config_path,
    ...listed(contract.spec_paths),
    ...declared,
  ])
}

export function specBasename(path) {
  return posix.basename(String(path ?? ''))
}
