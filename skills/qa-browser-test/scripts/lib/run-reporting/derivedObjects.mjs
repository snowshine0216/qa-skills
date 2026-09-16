// Pure: Save As copies and overwrite targets for one unit.
// Three provenance tiers (recorded, operator, inferred); never invented.

const HEX32 = /^[0-9A-Fa-f]{32}$/
const NAME_PREFIX = /name (\S+);/i
const SAVE_AS_201 = /saveAs\s*=>\s*201/i
const SAVE_AS_PATH = /instances\/saveAs/i
const SAVE_AS_SOURCE = /\/reports\/([0-9A-Fa-f]{32})\/instances\/saveAs/i
const HREF_EDIT = /\/([0-9A-Fa-f]{32})\/edit/i
const APP_OBJECT = /\/app\/[0-9A-Fa-f]{32}\/([0-9A-Fa-f]{32})/i
const OID_SUFFIX = /oid$/i
const NAME_SUFFIX = /name$/i

function isHex32(value) {
  return typeof value === 'string' && HEX32.test(value)
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function asArray(value) {
  return Array.isArray(value) ? value : []
}

function composeOpenUrl({ env, objectId }) {
  if (!env?.url || !env?.project_id || !objectId) return null
  return `${String(env.url).replace(/\/$/, '')}/app/${env.project_id}/${objectId}`
}

function derivedEntry({ name, objectId, kind, sourceObjectId, provenance, env }) {
  return {
    name: name ?? null,
    object_id: objectId,
    kind: kind ?? null,
    source_object_id: sourceObjectId ?? null,
    open_url: composeOpenUrl({ env, objectId }),
    provenance,
  }
}

function sourceFromObserved(observed) {
  if (!isPlainObject(observed)) return null
  if (isHex32(observed.originalOid)) return observed.originalOid
  if (isHex32(observed.sourceOid)) return observed.sourceOid
  return null
}

function extractRecorded({ result, env } = {}) {
  const state = isPlainObject(result?.instance_state) ? result.instance_state : null
  if (!state || !isHex32(state.savedOid)) return []
  return [derivedEntry({
    name: state.savedName ?? null,
    objectId: state.savedOid,
    kind: state.saveKind ?? null,
    sourceObjectId: sourceFromObserved(state),
    provenance: 'recorded',
    env,
  })]
}

function extractOperator({ operatorPins, env } = {}) {
  if (!isPlainObject(operatorPins)) return []
  return Object.entries(operatorPins).flatMap(([name, pin]) => {
    if (!isPlainObject(pin) || !isHex32(pin.object_id)) return []
    return [derivedEntry({
      name,
      objectId: pin.object_id,
      kind: pin.kind ?? null,
      sourceObjectId: isHex32(pin.source_oid) ? pin.source_oid : null,
      provenance: 'operator',
      env,
    })]
  })
}

function nameKeyForOidKey(keys, oidKey) {
  const prefix = oidKey.slice(0, -3).toLowerCase()
  return keys.find((key) => NAME_SUFFIX.test(key) && key.slice(0, -4).toLowerCase() === prefix)
}

function extractInferredObserved({ result, env } = {}) {
  return asArray(result?.check_results).flatMap((check) => {
    const observed = check?.evidence?.observed
    if (!isPlainObject(observed)) return []
    const keys = Object.keys(observed)
    const sourceObjectId = sourceFromObserved(observed)
    return keys.filter((key) => OID_SUFFIX.test(key)).flatMap((oidKey) => {
      const objectId = observed[oidKey]
      if (!isHex32(objectId)) return []
      const nameKey = nameKeyForOidKey(keys, oidKey)
      if (!nameKey) return []
      return [derivedEntry({
        name: typeof observed[nameKey] === 'string' ? observed[nameKey] : null,
        objectId, kind: observed.kind ?? observed.saveKind ?? null,
        sourceObjectId, provenance: 'inferred', env,
      })]
    })
  })
}

function kindFromObservedText(text) {
  if (/overwrite:\s*true/i.test(text)) return 'overwrite'
  if (/saveAs/i.test(text)) return 'save_as'
  if (/overwrite/i.test(text)) return 'overwrite'
  return null
}

function isVerificationCommit(text) {
  if (typeof text !== 'string') return false
  if (SAVE_AS_201.test(text)) return true
  return SAVE_AS_PATH.test(text) && /201/.test(text)
}

function inferredOidFromText(text) {
  const href = HREF_EDIT.exec(text) || APP_OBJECT.exec(text)
  if (href && isHex32(href[1])) return href[1]
  const banned = SAVE_AS_SOURCE.exec(text)?.[1]
  const tokens = text.match(/[0-9A-Fa-f]{32}/g) || []
  const pick = tokens.filter((hex) => hex !== banned).at(-1)
  return isHex32(pick) ? pick : null
}

function extractInferredVerification({ result, env } = {}) {
  return asArray(result?.verification).flatMap((item) => {
    const text = item?.observed
    if (!isVerificationCommit(text)) return []
    const objectId = inferredOidFromText(text)
    if (!objectId) return []
    return [derivedEntry({
      name: NAME_PREFIX.exec(text)?.[1] ?? null,
      objectId, kind: kindFromObservedText(text),
      sourceObjectId: null, provenance: 'inferred', env,
    })]
  })
}

function lookupSibling(siblingResults, key) {
  if (!siblingResults || typeof siblingResults !== 'object') return undefined
  if (typeof siblingResults.get === 'function') return siblingResults.get(key)
  return siblingResults[key]
}

function siblingHas(siblingResults, key) {
  if (!siblingResults || typeof siblingResults !== 'object') return false
  if (typeof siblingResults.has === 'function') return siblingResults.has(key)
  return Object.prototype.hasOwnProperty.call(siblingResults, key)
}

function siblingIds(siblingResults) {
  if (!siblingResults || typeof siblingResults !== 'object') return []
  if (typeof siblingResults.keys === 'function' && typeof siblingResults.get === 'function') {
    return [...siblingResults.keys()]
  }
  return Object.keys(siblingResults)
}

function ownList({ result, operatorPins, env }) {
  return dedupeByOid([
    ...extractRecorded({ result, env }),
    ...extractOperator({ operatorPins, env }),
    ...extractInferredObserved({ result, env }),
    ...extractInferredVerification({ result, env }),
  ])
}

function inheritSibling({ unitId, siblingResults, operatorPins, env } = {}) {
  if (typeof unitId !== 'string' || !unitId.includes('--consumption')) return []
  const authoringId = unitId.replace('--consumption', '--authoring')
  if (siblingHas(siblingResults, authoringId)) {
    return ownList({ result: lookupSibling(siblingResults, authoringId), operatorPins, env })
  }
  const dash = unitId.indexOf('--')
  if (dash < 0) return []
  const prefix = `${unitId.slice(0, dash)}--`
  const match = siblingIds(siblingResults).find((id) => id !== unitId && String(id).startsWith(prefix))
  if (!match) return []
  return ownList({ result: lookupSibling(siblingResults, match), operatorPins, env })
}

function dedupeByOid(entries) {
  return entries.reduce((acc, entry) => {
    const oid = entry?.object_id
    if (!isHex32(oid)) return acc
    const key = oid.toLowerCase()
    if (acc.seen.has(key)) return acc
    return { seen: new Set([...acc.seen, key]), items: [...acc.items, entry] }
  }, { seen: new Set(), items: [] }).items
}

export function derivedObjectsForUnit({ result, siblingResults, operatorPins, unitId, env } = {}) {
  try {
    const own = ownList({ result, operatorPins, env })
    return own.length > 0 ? own : inheritSibling({ unitId, siblingResults, operatorPins, env })
  } catch {
    return []
  }
}
