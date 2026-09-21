import {
  isPageObjectPath,
  validWdioPath,
  validateDeclaredOwners,
} from './validateReuseOwnership.mjs'
export { validateReuseChangedPaths } from './validateReuseOwnership.mjs'

const VERSION = 'wdio-page-object-reuse/v1'
const DECISIONS = new Set([
  'reuse_existing',
  'extend_existing',
  'new_surface',
  'not-applicable',
])
const OPERATION_KEYS = [
  'behavior', 'candidates', 'caseStepRefs', 'decision', 'id', 'method',
  'minimalChange', 'newSurfaceReason', 'ownerPath', 'searches', 'similarSpecs',
]
const HEX40_OR_64 = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/
const HEX64 = /^[a-f0-9]{64}$/

const listed = (value) => Array.isArray(value) ? value : []
const present = (value) => String(value ?? '').trim()
const exactKeys = (value, keys) => (
  value && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).sort().join('|') === [...keys].sort().join('|')
)

export function canonicalStepRefs(contract = {}) {
  return listed(contract.selected_cases).flatMap((testCase) => (
    listed(testCase?.procedure?.steps).map((_, index) => `${present(testCase?.id)}#${index + 1}`)
  ))
}

function sourceErrors({ path, method, sourceSha256, sourceFiles, prefix }) {
  const source = sourceFiles[path]
  if (!source) return [`${prefix}.path ${path} is absent at sourceRevision`]
  const errors = []
  if (source.parseError) errors.push(`${prefix}.path ${path} cannot resolve definitions: ${source.parseError}`)
  if (sourceSha256 && source.sha256 !== sourceSha256) {
    errors.push(`${prefix}.sourceSha256 does not match historical source ${path}`)
  }
  if (method && !listed(source.definitions).includes(method)) {
    errors.push(`${prefix}.method ${method} does not resolve in historical source ${path}`)
  }
  return errors
}

function candidateErrors(candidate, context) {
  const { index, operationIndex, inventoryPaths, sourceFiles } = context
  const prefix = `operations[${operationIndex}].candidates[${index}]`
  if (!exactKeys(candidate, ['path', 'method', 'sourceSha256', 'compatibility'])) {
    return [`${prefix} must have exact keys path, method, sourceSha256, compatibility`]
  }
  const errors = []
  if (!isPageObjectPath(candidate.path)) errors.push(`${prefix}.path must stay under tests/wdio/pageObjects/`)
  if (!present(candidate.method)) errors.push(`${prefix}.method must be non-empty`)
  if (!HEX64.test(present(candidate.sourceSha256))) errors.push(`${prefix}.sourceSha256 must be 64 hex`)
  if (!present(candidate.compatibility)) errors.push(`${prefix}.compatibility must be non-empty`)
  if (!inventoryPaths.has(candidate.path)) errors.push(`${prefix}.path must appear in source_inventory.json`)
  return [...errors, ...sourceErrors({
    path: candidate.path,
    method: candidate.method,
    sourceSha256: candidate.sourceSha256,
    sourceFiles,
    prefix,
  })]
}

function similarSpecErrors(spec, context) {
  const prefix = `operations[${context.operationIndex}].similarSpecs[${context.index}]`
  if (!exactKeys(spec, ['path', 'line'])) return [`${prefix} must have exact keys path, line`]
  const source = context.sourceFiles[spec.path]
  const errors = []
  if (!validWdioPath(spec.path)) errors.push(`${prefix}.path must stay under tests/wdio/`)
  if (!/\.spec\.[jt]sx?$/.test(spec.path)) errors.push(`${prefix}.path must identify a WDIO spec`)
  if (!context.inventoryPaths.has(spec.path)) errors.push(`${prefix}.path must appear in source_inventory.json`)
  if (!source) errors.push(`${prefix}.path ${spec.path} is absent at sourceRevision`)
  if (!Number.isInteger(spec.line) || spec.line < 1 || (source && spec.line > source.lineCount)) {
    errors.push(`${prefix}.line must resolve in historical source ${spec.path}`)
  }
  return errors
}

function decisionErrors(operation, declared) {
  const prefix = `operations[${operation.index}]`
  const errors = []
  const isNotApplicable = operation.decision === 'not-applicable'
  if (!isNotApplicable && listed(operation.searches).length === 0) errors.push(`${prefix}.searches must be non-empty`)
  listed(operation.searches).forEach((search, index) => {
    if (typeof search !== 'string' || !present(search)) {
      errors.push(`${prefix}.searches[${index}] must be a non-empty string`)
    }
  })
  if (!isNotApplicable && listed(operation.similarSpecs).length === 0) errors.push(`${prefix}.similarSpecs must be non-empty`)
  if (!isNotApplicable && listed(operation.candidates).length === 0) errors.push(`${prefix}.candidates must be non-empty`)
  if (isNotApplicable && [operation.ownerPath, operation.method, operation.minimalChange, operation.newSurfaceReason].some(present)) {
    errors.push(`${prefix} not-applicable ownership fields must be empty`)
  }
  if (!isNotApplicable && (!isPageObjectPath(operation.ownerPath) || !present(operation.method))) {
    errors.push(`${prefix} ownerPath and method must identify tests/wdio/pageObjects/ ownership`)
  }
  if (operation.decision === 'reuse_existing' && present(operation.minimalChange)) errors.push(`${prefix}.minimalChange must be empty for reuse_existing`)
  if (operation.decision === 'extend_existing' && !present(operation.minimalChange)) errors.push(`${prefix}.minimalChange is required for extend_existing`)
  if (operation.decision === 'extend_existing' && declared.get(operation.ownerPath) !== 'modify') errors.push(`${prefix}.ownerPath must be a declared modify`)
  if (
    operation.decision === 'extend_existing'
    && !listed(operation.candidates).some((candidate) => candidate?.path === operation.ownerPath)
  ) errors.push(`${prefix}.ownerPath must be one of the inspected existing candidates`)
  if (
    operation.decision === 'reuse_existing'
    && !listed(operation.candidates).some((candidate) => (
      candidate?.path === operation.ownerPath && candidate?.method === operation.method
    ))
  ) errors.push(`${prefix} reused owner and method must match an inspected candidate`)
  if (operation.decision === 'new_surface' && !present(operation.newSurfaceReason)) errors.push(`${prefix}.newSurfaceReason is required for new_surface`)
  if (!['new_surface', 'not-applicable'].includes(operation.decision) && present(operation.newSurfaceReason)) errors.push(`${prefix}.newSurfaceReason must be empty`)
  return errors
}

function operationErrors(operation, index, context) {
  const prefix = `operations[${index}]`
  if (!exactKeys(operation, OPERATION_KEYS)) return [`${prefix} has invalid keys`]
  const errors = []
  if (!present(operation.id)) errors.push(`${prefix}.id must be non-empty`)
  if (!present(operation.behavior)) errors.push(`${prefix}.behavior must be non-empty`)
  if (!DECISIONS.has(operation.decision)) errors.push(`${prefix}.decision is invalid`)
  if (!Array.isArray(operation.caseStepRefs) || operation.caseStepRefs.length === 0) errors.push(`${prefix}.caseStepRefs must be non-empty`)
  for (const ref of listed(operation.caseStepRefs)) {
    if (!context.stepRefs.has(ref)) errors.push(`${prefix}.caseStepRefs contains unknown ref ${ref}`)
  }
  const wrapped = { ...operation, index }
  errors.push(...decisionErrors(wrapped, context.declared))
  listed(operation.candidates).forEach((candidate, candidateIndex) => {
    errors.push(...candidateErrors(candidate, {
      ...context, index: candidateIndex, operationIndex: index,
    }))
  })
  listed(operation.similarSpecs).forEach((spec, specIndex) => {
    errors.push(...similarSpecErrors(spec, {
      ...context, index: specIndex, operationIndex: index,
    }))
  })
  if (operation.decision === 'reuse_existing') {
    errors.push(...sourceErrors({
      path: operation.ownerPath,
      method: operation.method,
      sourceFiles: context.sourceFiles,
      prefix,
    }))
  }
  return errors
}

export function validateReuseEvidence({ evidence, contract = {}, inventory = {}, sourceFiles = {} } = {}) {
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) {
    return { ok: false, errors: ['page_object_reuse.json must be an object'] }
  }
  const errors = []
  if (!exactKeys(evidence, ['version', 'sourceRevision', 'newPageObjectFiles', 'operations'])) errors.push('reuse evidence has invalid top-level keys')
  if (evidence.version !== VERSION) errors.push(`reuse evidence version must be ${VERSION}`)
  if (!HEX40_OR_64.test(present(evidence.sourceRevision))) errors.push('sourceRevision must be a full 40- or 64-hex revision')
  if (!Array.isArray(evidence.newPageObjectFiles)) errors.push('newPageObjectFiles must be an array')
  if (!Array.isArray(evidence.operations)) errors.push('operations must be an array')
  const stepRefs = new Set(canonicalStepRefs(contract))
  const declared = new Map(listed(contract.declared_changes).map((change) => [change?.path, change?.action]))
  const inventoryPaths = new Set(listed(inventory.wdio_paths))
  listed(evidence.operations).forEach((operation, index) => {
    errors.push(...operationErrors(operation, index, { stepRefs, declared, inventoryPaths, sourceFiles }))
  })
  const operationIds = listed(evidence.operations).map((operation) => operation?.id)
  if (new Set(operationIds).size !== operationIds.length) errors.push('operation ids must be unique')
  for (const ref of stepRefs) {
    if (!listed(evidence.operations).some((operation) => listed(operation?.caseStepRefs).includes(ref))) errors.push(`operations must cover ${ref}`)
  }
  errors.push(...validateDeclaredOwners({ evidence, contract, sourceFiles }))
  return { ok: errors.length === 0, errors }
}
