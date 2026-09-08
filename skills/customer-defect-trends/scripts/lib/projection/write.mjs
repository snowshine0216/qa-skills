import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { readAnalyticsSnapshot } from '../analytics/write.mjs'
import { decorateRecordsFromSidecars } from '../classification/loadSidecars.mjs'
import { readCustomerIndex } from '../customer/index.mjs'
import { listDrafts } from '../overlay/draftSchema.mjs'
import { listRecords } from '../record/persist.mjs'
import { projectRecords } from './project.mjs'
import { applyDrafts } from './withDrafts.mjs'

export function managerProjectionPath(outputRoot) {
  return join(outputRoot, 'projections', 'manager.json')
}

const emptyRegistries = () => ({ deliverySurface: [], capability: [] })

const tokensOf = (value, fallback) =>
  (value && Array.isArray(value.tokens) ? [...value.tokens] : fallback)

async function loadTokenList(path, fallback) {
  return tokensOf(await readJson(path, null), fallback)
}

export async function loadRegistries({ outputRoot, skillDir }) {
  const starter = await loadTokenList(
    join(skillDir, 'config', 'delivery-surface-starter.json'),
    [],
  )
  const deliverySurface = await loadTokenList(
    join(outputRoot, 'registries', 'delivery-surface.json'),
    starter,
  )
  const capability = await loadTokenList(
    join(outputRoot, 'registries', 'capability.json'),
    [],
  )
  return { deliverySurface, capability }
}

const resolveRegistries = (outputRoot, options) => {
  if (options.registries) return options.registries
  if (options.skillDir) return loadRegistries({ outputRoot, skillDir: options.skillDir })
  return emptyRegistries()
}

const resolveCustomerIndex = (outputRoot, options) => {
  if (Object.hasOwn(options, 'customerIndex')) return options.customerIndex
  return readCustomerIndex(outputRoot)
}

async function loadAnalyticsBundle(outputRoot) {
  const bundle = await readAnalyticsSnapshot(outputRoot)
  if (!Array.isArray(bundle.metrics)) return undefined
  return bundle
}

export async function writeManagerProjection(outputRoot, options = {}) {
  const records = options.records ?? await listRecords(outputRoot)
  const drafts = options.drafts ?? await listDrafts(outputRoot)
  const registries = await resolveRegistries(outputRoot, options)
  const customerIndex = await resolveCustomerIndex(outputRoot, options)
  const merged = applyDrafts(records, drafts)
  const decorated = await decorateRecordsFromSidecars(merged, outputRoot)
  const projection = projectRecords(
    decorated,
    registries,
    customerIndex,
    options.pointer,
    await loadAnalyticsBundle(outputRoot),
  )
  const path = managerProjectionPath(outputRoot)
  await writeJsonAtomic(path, projection)
  return { path, projection }
}
