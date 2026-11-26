// readDelivery: the `delivery` collect source (SPEC-feature-delivery §3, plan D1, D2) →
// { rows, quarantine, receipts, notes }. One receipt per release read (`delivery@<r>`); a frozen
// release is skipped by the plan (plan.mjs) and has no receipt, so its rows are kept as they are.
// I/O wiring only: releases are read one after another through one Jira invoker and one paced gh
// runner (30 searches a minute across every release; the gap honours HARNESS_DELIVERY_MIN_GAP_MS, tests only);
// the PR cache is loaded once and saved once.
// T6: then the customer-defect-analysis causation read, receipt `delivery-causation` (not per release).
import { dirname, join } from 'node:path'
import { countingRunner, createGhRunner } from '../github/ghRunner.mjs'
import { createInvoker } from '../jira/client.mjs'
import { readCausations } from './causationRead.mjs'
import { BLAME_GAP_MS, createPacer, minGapFrom } from './pacer.mjs'
import { emptyBlameCache, loadBlameCache, saveBlameCache } from './blameCache.mjs'
import { emptyCache, loadPrCache, savePrCache } from './prCache.mjs'
import { deliveryReceipt } from './receipt.mjs'
import { readReleaseWithPrs } from './releaseRead.mjs'

const TITLE_CACHE_FILE = 'delivery-pr-titles.json'
const BLAME_CACHE_FILE = 'delivery-blame.json'
const DELIVERY_LANES = new Set(['delivery-feature', 'delivery-defect', 'delivery-customer', 'delivery-pr', 'delivery-blame'])

const configError = (plan, startedAt) => ({
  rows: [], quarantine: [],
  receipts: plan.receiptIds.map((sourceId) => deliveryReceipt({
    sourceId, startedAt, finishedAt: new Date().toISOString(), error: 'CONFIG_INVALID',
    warnings: [{ code: 'CONFIG_INVALID', fields: plan.configErrors }],
  })),
  notes: { configErrors: plan.configErrors, skipped: [], releases: [] },
})

// Each release reads the caches the previous one left (the PR cache and, T8, the blame cache).
const readSequentially = (releases, caches, readOne) => releases.reduce(async (done, release) => {
  const acc = await done
  const result = await readOne(release, acc.caches)
  return { results: [...acc.results, result], caches: { prs: result.cache, blame: result.blameCache ?? acc.caches.blame } }
}, Promise.resolve({ results: [], caches }))

// A cache that cannot be saved costs only re-searches next time; it never fails the read.
const saveCache = (cachePath, cache, save = savePrCache) => {
  try {
    save(cachePath, cache)
    return null
  } catch (error) {
    return String(error?.code ?? 'CACHE_SAVE_FAILED')
  }
}

// T6: the causation read (causationRead.mjs) has its own receipt and runs after the releases, whichever
// releases were read; its PR titles are cached next to the PR cache. No root (or no folder): no receipt.
const readCausation = async ({ causationRoot, owners, run, readAt, cachePath }) => {
  if (!causationRoot) return { rows: [], receipt: null, notes: { files: 0, missing: true } }
  return readCausations({ root: causationRoot, owners, run, readAt, titleCachePath: cachePath ? join(dirname(cachePath), TITLE_CACHE_FILE) : null })
}

// plan: deliveryPlan(...); config: the parsed feature-delivery config (null when invalid);
// tested: feature keys the plan / run lanes worked on (aiTested); gh: { run?, now?, sleep? } (tests);
// cachePath: <data dir>/cache/delivery-prs.json or null; storedRows: the ledger's latest rows;
// causationRoot: <data root>/output/customer-defect-analysis or null (T6).
export const readDelivery = async ({ plan, config, tested = [], readAt = new Date().toISOString(), scriptPath, run, timeoutMs, gh = {}, cachePath = null, storedRows = [], causationRoot = null }) => {
  const startedAt = new Date().toISOString()
  if (!config || plan.configErrors.length) return configError(plan, startedAt)
  const client = createInvoker({ scriptPath, run, timeoutMs })
  const ghRunner = countingRunner(gh.run ?? createGhRunner())
  const ghContext = {
    run: ghRunner.run, pace: createPacer({ now: gh.now, sleep: gh.sleep, minGapMs: minGapFrom(process.env) }),
    blamePace: createPacer({ now: gh.now, sleep: gh.sleep, minGapMs: minGapFrom(process.env, BLAME_GAP_MS) }), // T8
  }
  const storedDelivery = storedRows.filter((r) => DELIVERY_LANES.has(r?.lane))
  const testedKeys = new Set(tested)
  const blamePath = cachePath ? join(dirname(cachePath), BLAME_CACHE_FILE) : null
  const start = { prs: cachePath ? loadPrCache(cachePath) : emptyCache(), blame: blamePath ? loadBlameCache(blamePath) : emptyBlameCache() }
  const { results, caches } = await readSequentially(plan.read, start, (release, current) =>
    readReleaseWithPrs({ invoke: client.invoke, gh: ghContext, release, config, readAt, tested: testedKeys, cache: current.prs, blameCache: current.blame, storedRows: storedDelivery }))
  // Saved independently: a failed PR-cache save must not cost the blame cache (review, 2026-11-26).
  const cacheErrors = cachePath && plan.read.length ? [saveCache(cachePath, caches.prs), saveCache(blamePath, caches.blame, saveBlameCache)] : []
  const cacheError = cacheErrors.find(Boolean) ?? null
  const causation = await readCausation({ causationRoot, owners: config.githubOwners, run: ghRunner.run, readAt, cachePath })
  return {
    rows: [...results.flatMap((r) => r.rows), ...causation.rows],
    quarantine: results.flatMap((r) => r.quarantine),
    receipts: [...results.map((r) => r.receipt), ...(causation.receipt ? [causation.receipt] : [])],
    notes: {
      releases: results.map((r) => r.notes), skipped: plan.skipped, causation: causation.notes,
      calls: client.calls(), ghCalls: ghRunner.count(), ...(cacheError ? { cacheError } : {}),
    },
  }
}
