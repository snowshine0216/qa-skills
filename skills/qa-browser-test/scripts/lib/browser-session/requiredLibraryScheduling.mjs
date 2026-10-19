import { laneForLibraryScenario, librarySetupBlocked, requiredLibraryUser, hasRequiredLibraryPolicy } from '../environment/libraryExecutionPolicy.mjs'
import { deriveLaneSessionName } from './sessionName.mjs'

const idOf = (unit) => unit?.id ?? unit?.unit_id
const frozenUnit = (unit, manifest) => (manifest?.execution_units ?? []).find((row) => idOf(row) === idOf(unit)) ?? {}

export function isLibraryExecutionUnit(unit, manifest) {
  const surface = frozenUnit(unit, manifest).surface ?? unit?.surface ?? unit?.v3?.surface ?? idOf(unit)?.split('--')[1]
  return !surface || /^library(?:[-./]|$)/i.test(surface)
}

export function requiredLibraryLane(unit, manifest) {
  if (!isLibraryExecutionUnit(unit, manifest)) return null
  const frozen = frozenUnit(unit, manifest)
  if (!/^(scenario-\d+)(?:--|$)/.test(idOf(unit) ?? '') && !frozen.campaign_id) {
    throw librarySetupBlocked({ code: 'REQUIRED_LIBRARY_CAMPAIGN_ID_INVALID', detail: 'v3 lane identity must come from a frozen campaign' })
  }
  const source = frozen.source_scenario_id ?? unit?.source_scenario_id
    ?? /^(scenario-\d+)(?:--|$)/.exec(idOf(unit) ?? '')?.[1]
  const lane = frozen.campaign_id ? frozenCampaignLane(frozen, manifest) : laneForLibraryScenario(source)
  const producer = unit?.producer_account_username
  if (producer && producer !== requiredLibraryUser(lane)) {
    throw librarySetupBlocked({ code: 'REQUIRED_LIBRARY_PRODUCER_ACCOUNT_CONFLICT', detail: 'retained fixture belongs to an account different from its assigned plan lane' })
  }
  return lane
}


function frozenCampaignLane(unit, manifest) {
  const campaigns = manifest?.campaigns ?? []
  const matches = campaigns.filter((campaign) => campaign.id === unit.campaign_id)
  if (matches.length !== 1) throw librarySetupBlocked({ code: 'REQUIRED_LIBRARY_CAMPAIGN_ID_INVALID',
    detail: 'v3 assigned lane requires one authoritative frozen campaign identity' })
  return (campaigns.indexOf(matches[0]) % 5) + 1
}

const fixtureName = (value) => typeof value === 'string' ? value : value?.name ?? value?.object_id ?? value?.id

function fixtureNames(unit, manifest) {
  const frozen = frozenUnit(unit, manifest)
  // The canonical progress renderer's absence sentinel does not reserve a fixture.
  return [...new Set([
    unit?.fixture_name, fixtureName(unit?.fixture), fixtureName(unit?.v3?.fixture), fixtureName(frozen.fixture),
    ...(Array.isArray(unit?.required_objects) ? unit.required_objects.map(fixtureName) : []),
    ...(manifest?.checks ?? []).filter((check) => check.unit_id === idOf(unit)).map((check) => check.fixture_name),
  ].filter((name) => typeof name === 'string' && name.length > 0 && name.trim() !== '(none)'))]
}

// Only narrows already eligible candidates: dependencies retain their upstream authority.
// Shared fixtures are conservatively exclusive, including across active reservations.
export function selectRequiredLibraryUnits(units, { active = [], manifest, limit = Math.max(0, 5 - active.length) } = {}) {
  // Drain the active surface partition before switching session/account domains.
  const activeKinds = new Set(active.map((unit) => isLibraryExecutionUnit(unit, manifest)))
  if (activeKinds.size > 1) return []
  const libraryRound = activeKinds.size ? [...activeKinds][0] : units.some((unit) => isLibraryExecutionUnit(unit, manifest))
  const occupied = new Set(active.map((unit) => requiredLibraryLane(unit, manifest)))
  const fixtures = new Set(active.flatMap((unit) => fixtureNames(unit, manifest)))
  const selected = []
  for (const unit of units) {
    if (selected.length >= limit) break
    if (isLibraryExecutionUnit(unit, manifest) !== libraryRound) continue
    const lane = requiredLibraryLane(unit, manifest)
    const resources = fixtureNames(unit, manifest)
    if ((lane !== null && occupied.has(lane)) || resources.some((name) => fixtures.has(name))) continue
    selected.push(unit)
    if (lane !== null) occupied.add(lane)
    resources.forEach((name) => fixtures.add(name))
  }
  return selected
}

export function requiredLibrarySession(runDir, unit, manifest, proposedSession) {
  const lane = requiredLibraryLane(unit, manifest)
  if (lane === null) return proposedSession
  const expected = deriveLaneSessionName(runDir, lane)
  if (proposedSession !== undefined && proposedSession !== expected) {
    throw librarySetupBlocked({ code: 'REQUIRED_LIBRARY_LANE_ASSIGNMENT', detail: 'prepared request no longer matches its assigned plan lane' })
  }
  return expected
}

// Prompt access references remain runtime variable names, never password values.
export function requiredLibraryPromptEnvironment(envInfo, lane) {
  const existing = envInfo.envs?.library ?? {}
  return { ...envInfo, envs: { ...envInfo.envs, library: { ...existing,
    users: { ...existing.users, default: { user: requiredLibraryUser(lane), pass_env: `QA_LANE_${lane}_PASS` } },
  } } }
}

export function libraryEntryAccess({ runDir, scenario, envInfo, coverageManifest, laneSession, validate = false }) {
  if (!hasRequiredLibraryPolicy(envInfo) || !isLibraryExecutionUnit(scenario, coverageManifest)) return { envInfo, laneSession }
  return {
    envInfo: requiredLibraryPromptEnvironment(envInfo, requiredLibraryLane(scenario, coverageManifest)),
    laneSession: requiredLibrarySession(runDir, scenario, coverageManifest, validate ? laneSession : undefined),
  }
}

export function assertRequiredLibraryBatch(units, envInfo, manifest) {
  if (!hasRequiredLibraryPolicy(envInfo)) return
  if (selectRequiredLibraryUnits(units, { manifest }).length !== units.length) {
    throw librarySetupBlocked({ code: 'REQUIRED_LIBRARY_ASSIGNMENT_CONFLICT',
      detail: 'concurrent requests must use distinct assigned lanes and fixtures' })
  }
}
