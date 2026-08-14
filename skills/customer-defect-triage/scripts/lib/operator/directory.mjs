import roster from '../../../config/eligible-roster.json' with { type: 'json' }
import { canonicalJson } from '../canonical-json.mjs'
import { sha256 } from '../sha256.mjs'

export const OPERATOR_SCHEMA = 'customer-defect-triage/operator-directory/v1'
export const DIRECTORY_PATH = 'skills/customer-defect-triage/config/operator-directory.json'
export const XUYIN_ACCOUNT_ID = '5c6689ca27daf22edc5dc5be'
export const ALLOWED_ROLES = Object.freeze(['recorded_operator', 'triage_lead'])

const hasText = (value) => typeof value === 'string' && value.length > 0
const unique = (items) => Array.isArray(items) && items.length > 0
  && items.every((item) => hasText(item)) && new Set(items).size === items.length

const operatorFields = ({ accountId, displayName, enabled, roles }) => ({
  accountId, displayName, enabled, roles: [...roles],
})

export const operatorsVersion = (operators) => sha256(canonicalJson(
  (operators ?? []).map(operatorFields),
))

const validOperator = (row) => Boolean(row) && hasText(row.accountId) && hasText(row.displayName)
  && typeof row.enabled === 'boolean' && unique(row.roles)

export const productionOperators = (policy = roster) => (policy.candidates ?? []).map((row) => ({
  accountId: row.accountId,
  displayName: row.candidateName,
  enabled: true,
  roles: row.accountId === XUYIN_ACCOUNT_ID ? [...ALLOWED_ROLES] : [ALLOWED_ROLES[0]],
}))

export const validateOperatorDirectory = (document) => {
  const operators = document?.operators
  if (document?.schemaVersion !== OPERATOR_SCHEMA || !Array.isArray(operators)
    || operators.length === 0 || !operators.every(validOperator)
    || new Set(operators.map((row) => row.accountId)).size !== operators.length) {
    throw new Error('Operator directory is invalid')
  }
  const version = operatorsVersion(operators)
  if (document.version !== version) {
    throw new Error('Operator directory version does not match operators')
  }
  return Object.freeze({
    schemaVersion: document.schemaVersion,
    version,
    operators: Object.freeze(operators.map((row) => Object.freeze(operatorFields(row)))),
  })
}

export const requireProductionDirectory = (directory, policy = roster) => {
  if (canonicalJson(directory.operators) !== canonicalJson(productionOperators(policy))) {
    throw new Error('Operator directory must match the approved twelve identities')
  }
  return directory
}

export const findOperator = (directory, accountId) =>
  (directory.operators ?? []).find((row) => row.accountId === accountId) ?? null
