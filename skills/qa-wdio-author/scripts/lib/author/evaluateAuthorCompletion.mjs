import {
  approvedPathAllowlist,
  requiredExistingPaths,
  specBasename,
} from './approvedPaths.mjs'
import { coverageReceiptErrors } from './coverageReceipt.mjs'

function listed(value) {
  return Array.isArray(value) ? value : []
}

function textOf(fileTexts, path) {
  return String(fileTexts?.[path] ?? '')
}

function receiptErrors(receipt) {
  if (receipt == null) return ['missing receipt']
  return []
}

function missingPathErrors(contract, existingPaths) {
  const present = new Set(listed(existingPaths))
  return requiredExistingPaths(contract).flatMap((path) => {
    if (present.has(path)) return []
    if (path === contract.config_path) return [`missing config ${path}`]
    if (listed(contract.spec_paths).includes(path)) return [`missing spec ${path}`]
    return [`missing path ${path}`]
  })
}

function selectedCaseErrors(contract, fileTexts) {
  const configText = textOf(fileTexts, contract.config_path)
  return listed(contract.selected_cases).flatMap((item) => {
    const id = String(item?.id ?? '')
    if (!id) return []
    const specText = textOf(fileTexts, item.spec_path)
    const specErr = specText.includes(id)
      ? []
      : [`${id} is absent from spec ${item.spec_path}`]
    const configErr = configText.includes(id)
      ? []
      : [`${id} is absent from config ${contract.config_path}`]
    return [...specErr, ...configErr]
  })
}

function duplicateBasenameErrors(specPaths) {
  const counted = specPaths.reduce((acc, path) => {
    const name = specBasename(path)
    if (!name) return acc
    return { ...acc, [name]: (acc[name] || 0) + 1 }
  }, {})
  return Object.keys(counted)
    .filter((name) => counted[name] > 1)
    .map((name) => `duplicate spec basename ${name}`)
}

function configBasenameErrors(contract, fileTexts) {
  const specPaths = listed(contract.spec_paths)
  const configText = textOf(fileTexts, contract.config_path)
  const mentioned = [...new Set(
    specPaths.map(specBasename).filter((name) => name && configText.includes(name)),
  )]
  return mentioned.flatMap((name) => {
    const matches = specPaths.filter((path) => specBasename(path) === name)
    if (matches.length <= 1) return []
    return [`config basename ${name} matches more than one spec_path`]
  })
}

function changedPathErrors(contract, changedPaths) {
  const allow = new Set(approvedPathAllowlist(contract))
  return listed(changedPaths)
    .filter((path) => !allow.has(path))
    .map((path) => `undeclared path ${path}`)
}

function checksErrors(checksOk) {
  if (checksOk === true || checksOk == null) return []
  if (checksOk === false) return ['targeted checks failed']
  if (checksOk?.ok) return []
  const extra = listed(checksOk?.errors)
  return extra.length ? extra : ['targeted checks failed']
}

function branchErrors(contract, branch) {
  if (branch === contract.head) return []
  return [`worktree branch ${branch || 'detached'} does not equal ${contract.head}`]
}

export function evaluateAuthorCompletion(input = {}) {
  const contract = input.contract || {}
  const errors = [
    ...receiptErrors(input.receipt),
    ...missingPathErrors(contract, input.existingPaths),
    ...selectedCaseErrors(contract, input.fileTexts),
    ...duplicateBasenameErrors(listed(contract.spec_paths)),
    ...configBasenameErrors(contract, input.fileTexts),
    ...changedPathErrors(contract, input.changedPaths),
    ...checksErrors(input.checksOk),
    ...branchErrors(contract, input.branch),
    ...coverageReceiptErrors(contract, input.coverageReceipt, input.fileTexts),
  ]
  return { ok: errors.length === 0, errors }
}
