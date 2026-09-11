import { PROJECT_ID, PRUNE_NAMES, CAPABILITY_PATCHES, RENAME_MAP, BCIN_9446_ROWS } from './inventoryCurateSpec.mjs'

const HEX32 = /[0-9A-Fa-f]{32}/g
const STALE_9446_FOLDER = 'shared reports/bcin-9446'

export function parseObjectGuid(objectId) {
  if (objectId == null) return null
  const text = String(objectId)
  if (/^[0-9A-Fa-f]{32}$/.test(text)) return text.toUpperCase()
  const tokens = text.match(HEX32) ?? []
  const found = tokens.find((token) => token.toUpperCase() !== PROJECT_ID)
  return found ? found.toUpperCase() : null
}

export function canonicalFolder(folderPath) {
  if (folderPath == null) return null
  return String(folderPath).replace(/^\/+|\/+$/g, '')
}

export function libraryOpenUrl(guid) {
  return `https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/app/${PROJECT_ID}/${guid}`
}

function isPrunedReport(object) {
  return object.object_type === 'report' && PRUNE_NAMES.has(object.name)
}

const BCIN_9446_NAMES = new Set(BCIN_9446_ROWS.map((row) => row[0]))

function isReplaceable9446(object) {
  return canonicalFolder(object.folder_path)?.toLowerCase() === STALE_9446_FOLDER
    && BCIN_9446_NAMES.has(object.name)
}

function mentions8337(value) {
  return /bcin-8337/i.test(String(value ?? ''))
}

function isBcin8337(object) {
  return mentions8337(object.folder_path) || (object.feature_tags ?? []).some(mentions8337)
}

function patchCapabilities(object) {
  const capabilities = CAPABILITY_PATCHES[object.name]
  return capabilities ? { ...object, capabilities: [...capabilities] } : { ...object }
}

function renameObject(object) {
  const name = RENAME_MAP[object.name]
  return name ? { ...object, name } : object
}

function repairBcin8337(object) {
  if (object.object_type !== 'report' || !isBcin8337(object)) return object
  const guid = parseObjectGuid(object.object_id)
  const open_url = guid ? libraryOpenUrl(guid) : null
  const capabilities = object.capabilities ?? []
  return {
    ...object,
    folder_path: 'Shared Reports/BCIN-8337',
    object_id: guid,
    open_url,
    source: 'created',
    deep: Boolean(guid || open_url || capabilities.length),
  }
}

const BCIN_9446_STAMP = '2026-09-10T10:45:40.000Z'
const BCIN_9446_RUN = '20260910T104540Z-3bf060bd'
const BCIN_9446_PATH = 'Shared Reports/BCIN-9446'

function bcin9446Object([name, object_type, object_id, capabilities]) {
  return {
    name,
    object_type,
    object_id,
    folder_path: BCIN_9446_PATH,
    owner: 'mstr1',
    project: 'MicroStrategy Tutorial',
    capabilities: [...capabilities],
    open_url: libraryOpenUrl(object_id),
    source: 'created',
    created_by_run: BCIN_9446_RUN,
    feature_tags: ['BCIN-9446'],
    captured_at: BCIN_9446_STAMP,
    last_seen_at: BCIN_9446_STAMP,
    deep: true,
  }
}

function rootPath(root) {
  return typeof root === 'string' ? root : root?.path ?? ''
}

function nextScanRoots(roots) {
  const kept = roots.filter((root) => {
    const path = rootPath(root)
    return !path.includes('02_Users/bxu') && !path.includes('02_Users/xuyin')
  })
  if (kept.some((root) => rootPath(root) === BCIN_9446_PATH)) return kept
  return [...kept, { path: BCIN_9446_PATH, recursive: true }]
}

export function curateInventory(inventory) {
  const kept = (inventory.objects ?? [])
    .filter((object) => !isPrunedReport(object) && !isReplaceable9446(object))
    .map(patchCapabilities)
    .map(renameObject)
    .map(repairBcin8337)
  return {
    ...inventory,
    objects: [...kept, ...BCIN_9446_ROWS.map(bcin9446Object)],
    scan_roots: nextScanRoots(inventory.scan_roots ?? []),
  }
}
