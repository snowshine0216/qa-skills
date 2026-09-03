import {
  CONTRACT_SCHEMA_VERSION_V1,
  CONTRACT_SCHEMA_VERSION_V2,
  CONTRACT_SCHEMA_VERSION_V3,
  CONTRACT_MODES,
  CONTRACT_TOP_LEVEL_KEYS,
  CONTRACT_TOP_LEVEL_KEYS_V2,
  CONTRACT_TOP_LEVEL_KEYS_V3,
  V2_CASE_KEYS,
} from './schema.mjs'
import { cloneSorted, freezeDeep, isPlainObject } from './canonicalize.mjs'
import { headBranch } from './paths.mjs'
import { wdioPathError } from './validatePaths.mjs'
import { userRoleErrors, bindingRequirementErrors, bindingDeclaredPathErrors } from './validateBindings.mjs'
import {
  specPathErrors,
  selectedCaseErrors,
  declaredChangeErrors,
  localCommandErrors,
  prErrors,
  ciErrors,
} from './validateIdentity.mjs'
import { selectedCaseProcedureErrors } from './validateProcedure.mjs'
import { coverageLedgerErrors } from './validateCoverage.mjs'
import { credentialErrors, topLevelKeyErrors } from './validateKeys.mjs'

const ALLOWED_ENVELOPE_KEYS = Object.freeze(['version'])
const KNOWN_VERSIONS = Object.freeze([
  CONTRACT_SCHEMA_VERSION_V1,
  CONTRACT_SCHEMA_VERSION_V2,
  CONTRACT_SCHEMA_VERSION_V3,
])
const HEX64 = /^[0-9a-f]{64}$/
const SUITE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const VERSION_ERROR = `version must be ${KNOWN_VERSIONS.join(' or ')}`

export function validateContractEnvelope(envelope) {
  if (envelope == null || typeof envelope !== 'object' || Array.isArray(envelope)) {
    throw new Error('contract envelope must be an object')
  }
  const extra = Object.keys(envelope).filter((key) => !ALLOWED_ENVELOPE_KEYS.includes(key))
  if (extra.length > 0) throw new Error(`unknown contract keys: ${extra.join(', ')}`)
  if (!KNOWN_VERSIONS.includes(envelope.version)) {
    throw new Error(`contract version must be ${KNOWN_VERSIONS.join(' or ')}`)
  }
  return { version: envelope.version }
}

function nonEmptyStringError(value, field) {
  if (typeof value === 'string' && value.trim() !== '') return null
  return `${field} must be a non-empty string`
}

function scalarErrors(contract) {
  const errors = []
  for (const field of ['repository', 'base', 'head']) {
    const error = nonEmptyStringError(contract[field], field)
    if (error) errors.push(error)
  }
  if (!CONTRACT_MODES.includes(contract.mode)) errors.push('mode must be refactor or create')
  if (typeof contract.suite_slug !== 'string' || !SUITE_SLUG.test(contract.suite_slug)) {
    errors.push('suite_slug must be kebab-case')
  }
  const configError = wdioPathError(contract.config_path, 'config_path')
  if (configError) errors.push(configError)
  return errors
}

function headFeatureErrors(contract, feature) {
  if (feature == null || String(feature).trim() === '') return []
  const expected = headBranch({ feature, suiteSlug: contract.suite_slug })
  if (expected == null || contract.head === expected) return []
  return [`head must equal ${expected}`]
}

function contractErrors(contract, feature, topLevelKeys, caseKeys) {
  return [
    ...credentialErrors(contract),
    ...topLevelKeyErrors(contract, topLevelKeys),
    ...scalarErrors(contract),
    ...specPathErrors(contract.spec_paths),
    ...selectedCaseErrors(contract.selected_cases, contract.spec_paths, caseKeys),
    ...declaredChangeErrors(contract.declared_changes),
    ...userRoleErrors(contract.user_roles),
    ...bindingRequirementErrors(contract.binding_requirements),
    ...bindingDeclaredPathErrors(
      contract.binding_requirements,
      contract.declared_changes,
      contract.spec_paths,
    ),
    ...localCommandErrors(contract.local_command, contract.config_path, contract.selected_cases),
    ...prErrors(contract.pr, contract.repository, contract.base),
    ...ciErrors(contract.ci, contract.config_path, contract.base, contract.head),
    ...headFeatureErrors(contract, feature),
  ]
}

function versionedErrors(contract, feature) {
  if (contract.version === CONTRACT_SCHEMA_VERSION_V1) {
    return contractErrors(contract, feature, CONTRACT_TOP_LEVEL_KEYS)
  }
  if (contract.version === CONTRACT_SCHEMA_VERSION_V2) {
    return [
      ...contractErrors(contract, feature, CONTRACT_TOP_LEVEL_KEYS_V2, V2_CASE_KEYS),
      ...selectedCaseProcedureErrors(contract.selected_cases),
      ...coverageLedgerErrors(contract),
    ]
  }
  if (contract.version === CONTRACT_SCHEMA_VERSION_V3) {
    const digestError = HEX64.test(String(contract.clarification_sha256 || ''))
      ? []
      : ['clarification_sha256 must be 64 hex']
    return [
      ...contractErrors(contract, feature, CONTRACT_TOP_LEVEL_KEYS_V3, V2_CASE_KEYS),
      ...selectedCaseProcedureErrors(contract.selected_cases, { allowClaimKeys: true }),
      ...coverageLedgerErrors(contract),
      ...digestError,
    ]
  }
  return [VERSION_ERROR]
}

export function validateContract(contract, { feature } = {}) {
  if (!isPlainObject(contract)) return { ok: false, errors: ['contract must be an object'] }
  const errors = versionedErrors(contract, feature)
  if (errors.length > 0) return { ok: false, errors }
  return { ok: true, value: freezeDeep(cloneSorted(contract)) }
}
