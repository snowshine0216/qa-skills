// Pure display boundary: resolve only mutable access prose, never coverage oracles.
import { resolveSlotRef } from '../environment/envParser.mjs'
import { laneForLibraryScenario } from '../environment/libraryExecutionPolicy.mjs'
import { isBlockTerminator, isFenceDelimiter, isSectionHeader,
  V1_SECTION_KEYS, V2_SECTION_KEYS } from '../progress-tracking/progressGrammar.mjs'

const SLOT_REFERENCE = /\{library\.([a-z0-9_]+)\.(url|user|pass|password)\}|\$\{QA_LIBRARY_([A-Z0-9_]+)_(URL|USER|PASS|PASSWORD)\}|\$\{QA_LANE_([1-5])_(USER|PASS)\}/g

function mapMutableProse(text, transform, legacy) {
  let mutable = false
  let inFence = false
  let inLegacyAccess = false
  return text.split('\n').map((line) => {
    if (isFenceDelimiter(line)) {
      inFence = !inFence
      return mutable ? transform(line) : line
    }
    if (inFence) return mutable ? transform(line) : line
    const marker = /^<!-- (\/?)library-unit-access -->\r?$/.exec(line)
    if (legacy && marker) {
      inLegacyAccess = !marker[1]
      mutable = inLegacyAccess
      return line
    }
    if (isBlockTerminator(line) || /^<!--\s*(?:unit|sid):/.test(line)) mutable = false
    const keys = legacy && !inLegacyAccess ? V1_SECTION_KEYS : V2_SECTION_KEYS
    const section = isSectionHeader(line, keys)
    if (section) mutable = ['Setup', 'Steps', 'Notes'].includes(section)
    if (!mutable) return line
    const prefix = section ? `**${section}:**` : ''
    return prefix + transform(line.slice(prefix.length))
  }).join('\n')
}

function unresolved(reference) {
  throw Object.assign(new Error(`PLAN_ACCESS_SLOT_UNRESOLVED: configure a supported explicit Library access slot for ${reference}`),
    { code: 'PLAN_ACCESS_SLOT_UNRESOLVED' })
}

function slotValue(library, lane, slot, kind, reference) {
  if (slot === 'default') {
    const value = kind === 'url' ? library.url : kind === 'user' ? lane?.user : lane?.password
    return value || unresolved(reference)
  }
  // Named passwords require a supported display/projection contract. Fail closed
  // instead of substituting administrator credentials for restricted-role users.
  if (kind === 'pass' || kind === 'password') return unresolved(reference)
  try {
    const value = resolveSlotRef({ library: library.declaredSlots }, 'library', slot, kind)
    if (!value || /[\r\n|]/.test(value)) return unresolved(reference)
    return value
  } catch { return unresolved(reference) }
}

export function resolveUnitAccessSlots(text, unit, planAccess, { legacy = false } = {}) {
  const library = planAccess?.library
  if (!library || !/^Library(?:-|$)/i.test(unit.surface)) return text
  const lane = library.lanes.find((row) => row.laneId === laneForLibraryScenario(unit.source_scenario_id))
  return mapMutableProse(text, (line) => line.replace(SLOT_REFERENCE,
    (reference, slot, kind, envSlot, envKind, laneId, laneKind) => {
      if (laneId) {
        const explicitLane = library.lanes.find((row) => row.laneId === Number(laneId))
        return (laneKind === 'USER' ? explicitLane?.user : explicitLane?.password) || unresolved(reference)
      }
      return slotValue(library, lane, slot ?? envSlot.toLowerCase(), kind ?? envKind.toLowerCase(), reference)
    }), legacy)
}

export function hasUnresolvedLibrarySlots(text, { legacy = false } = {}) {
  return mapMutableProse(text, (line) => line.replace(SLOT_REFERENCE, '\u0000'), legacy) !== text
}
