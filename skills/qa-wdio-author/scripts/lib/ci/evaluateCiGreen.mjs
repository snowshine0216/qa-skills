// PURE: this trigger is green iff SUCCESS + ParametersAction identity.
import { WDIO_BRANCH } from '../plan/authoringTargets.mjs'
import { CONFIG_FILE, isEmptyTcList } from './ciConstants.mjs'

const present = (value) => value != null && String(value).trim() !== ''

export function parametersFromActions(actions = []) {
  const action = (actions || []).find((entry) => (
    entry?._class === 'hudson.model.ParametersAction'
  ))
  const list = Array.isArray(action?.parameters) ? action.parameters : []
  return Object.fromEntries(list.map((entry) => [entry.name, entry.value]))
}

export function evaluateCiGreen(status = {}) {
  if (status.building === true) {
    return { green: false, terminal: false, reason: 'still building' }
  }
  if (!present(status.result)) {
    return { green: false, terminal: false, reason: 'result not set' }
  }
  if (status.result !== 'SUCCESS') {
    return { green: false, terminal: true, reason: `Jenkins result ${status.result}` }
  }
  const params = parametersFromActions(status.actions)
  const issues = []
  if (params.Branch !== WDIO_BRANCH) {
    issues.push(`ParametersAction Branch must be ${WDIO_BRANCH} (got ${params.Branch ?? 'missing'})`)
  }
  if (params.ConfigFile !== CONFIG_FILE) {
    issues.push(
      `ParametersAction ConfigFile must be ${CONFIG_FILE} (got ${params.ConfigFile ?? 'missing'})`,
    )
  }
  if (!isEmptyTcList(params.tcList)) {
    issues.push('ParametersAction tcList must be empty or absent')
  }
  if (issues.length > 0) return { green: false, terminal: true, reason: issues.join('; ') }
  return { green: true, terminal: true, reason: 'ci-green' }
}
