// PURE: this trigger is green iff SUCCESS + ParametersAction identity.
import { isEmptyTcList } from './ciConstants.mjs'

const present = (value) => value != null && String(value).trim() !== ''

export function parametersFromActions(actions = []) {
  const action = (actions || []).find((entry) => (
    entry?._class === 'hudson.model.ParametersAction'
  ))
  const list = Array.isArray(action?.parameters) ? action.parameters : []
  return Object.fromEntries(list.map((entry) => [entry.name, entry.value]))
}

export function evaluateCiGreen(status = {}, identity = {}) {
  if (status.building === true) {
    return { green: false, terminal: false, reason: 'still building' }
  }
  if (!present(status.result)) {
    return { green: false, terminal: false, reason: 'result not set' }
  }
  if (status.result !== 'SUCCESS') {
    return { green: false, terminal: true, reason: `Jenkins result ${status.result}` }
  }
  if (!present(identity.head)) {
    return { green: false, terminal: true, reason: 'identity.head is missing' }
  }
  if (!present(identity.configFile)) {
    return { green: false, terminal: true, reason: 'identity.configFile is missing' }
  }
  const params = parametersFromActions(status.actions)
  const issues = []
  if (!present(params.Branch) || params.Branch !== identity.head) {
    issues.push(`ParametersAction Branch must be ${identity.head} (got ${params.Branch ?? 'missing'})`)
  }
  if (!present(params.ConfigFile) || params.ConfigFile !== identity.configFile) {
    issues.push(
      `ParametersAction ConfigFile must be ${identity.configFile} (got ${params.ConfigFile ?? 'missing'})`,
    )
  }
  if (!isEmptyTcList(params.tcList)) {
    issues.push('ParametersAction tcList must be empty or absent')
  }
  if (issues.length > 0) return { green: false, terminal: true, reason: issues.join('; ') }
  return { green: true, terminal: true, reason: 'ci-green' }
}
