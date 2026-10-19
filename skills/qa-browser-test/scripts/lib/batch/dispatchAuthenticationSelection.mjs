import { requiredUserCapabilities } from '../browser-session/inventoryLaneDefaults.mjs'

// The pending batch owns selection and order; the frozen contract supplies
// requirements that the prompt's scenario projection need not contain.
const selectedAuthenticationUnits = (entries, manifest) => entries.map(({ scenario }) => {
  const frozen = manifest?.execution_units?.find((unit) => (unit.id ?? unit.unit_id) === scenario.id)
  return { ...scenario, ...frozen, id: scenario.id,
    requiredCapabilities: [...new Set([
      ...requiredUserCapabilities(scenario), ...requiredUserCapabilities(frozen),
    ])] }
})

export const buildDispatchAuthenticationEffect = ({
  dispatchEntries, coverageManifest, record, pendingLaneSessions,
  sessionOwnerDir, laneCount, parallel, runDir, envConfig,
}) => ({
  effect_id: JSON.stringify({ batch_hash: record.batch_hash,
    units: dispatchEntries.map((entry) => entry.scenario.id), pendingLaneSessions,
    sessionOwnerDir, laneCount, parallel }),
  record, runDir, laneCount, pendingLaneSessions, envConfig, sessionOwnerDir,
  unitIds: dispatchEntries.map((entry) => entry.scenario.id),
  runnableUnits: selectedAuthenticationUnits(dispatchEntries, coverageManifest),
})
