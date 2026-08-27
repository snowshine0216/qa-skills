const ci = (contract) => contract?.ci || {}

/** Pure: stored-job must-match identity from the approved contract. */
export function mustMatchIdentity(contract) {
  const row = ci(contract)
  return {
    configFile: row.config_file,
    storedBranch: row.base,
    scriptPath: row.script_path,
  }
}

/** Pure: completed-build ParametersAction identity from the approved contract. */
export function ciGreenIdentity(contract) {
  const row = ci(contract)
  return {
    head: row.head,
    configFile: row.config_file,
  }
}

/** Pure: operator-facing halt interpolation from the approved contract. */
export function ciHaltIdentity(contract) {
  const row = ci(contract)
  return {
    configFile: row.config_file,
    storedBranch: row.base,
    triggerHead: row.head,
  }
}
