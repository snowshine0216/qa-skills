// skills/fix-tracker/scripts/lib/sweep.mjs
import { writeFileSync, mkdirSync, renameSync } from 'node:fs'
import { dirname } from 'node:path'
import { loadRegistry, readState, writeState, mergeJqlSeed, promoteQueued, addEntry, shouldArchive, applyBuiltLifecycle } from './registry.mjs'
import { snapshotPath, registryPath } from './paths.mjs'
import { classifyFix } from './model.mjs'
import { resolveFix } from './resolve.mjs'
import { mergeTargetHistory } from './containment/targetHistory.mjs'
import { normalizeLegacyTerminalTargets } from './containment/targetHistory.mjs'
import { compileRouteCatalog } from './routing/routeCatalog.mjs'
import { createResolverEvidenceContext } from './resolve/context.mjs'
import { mapConcurrent } from './execution/concurrency.mjs'

function writeJsonAtomic(path, obj) {
  mkdirSync(dirname(path), { recursive: true })
  const tmp = `${path}.tmp`
  writeFileSync(tmp, `${JSON.stringify(obj, null, 2)}\n`)
  renameSync(tmp, path)
}

// Pure: is this cached state fully Built (skip re-resolve)?
function hasGenericRoute(topology, rootPr, releaseLine) {
  const repository = rootPr ? `${rootPr.owner}/${rootPr.repo}` : null
  return Boolean(repository && releaseLine && topology?.routes?.[repository]?.[releaseLine])
}

function isBuiltState(state, topology, rootPr, releaseLine) {
  return state?.column === 'built'
    && !Array.isArray(state?.terminal?.targets)
    && !hasGenericRoute(topology, rootPr, releaseLine ?? state.release_line)
}

// Pure: carry a previously-seen terminal war/image across a re-resolve. A non-Built fix is
// re-resolved every sweep, and Jenkins can discard the war/image build between sweeps
// (BCIN-8897 retention race), so the fresh resolve may return a null terminal for a build we
// already saw. A cached non-null war/image wins — this both prevents null-erasure and keeps
// the reported version stable (the first-seen build is canonical; no drift as builds age
// out). Fresh non-terminal fields (hops) and the fresh seen/since are kept as-is.
export function stickyTerminal(fresh, cached, observedAt) {
  if (fresh.terminal?.targets) {
    return { ...fresh, terminal: { ...fresh.terminal, targets: mergeTargetHistory(fresh.terminal.targets, cached?.terminal?.targets, { observedAt }) } }
  }
  const cw = cached?.terminal?.war ?? null
  const ci = cached?.terminal?.image ?? null
  if (!cw && !ci) return fresh
  return {
    ...fresh,
    terminal: {
      ...fresh.terminal,
      war: cw ?? fresh.terminal?.war ?? null,
      image: ci ?? fresh.terminal?.image ?? null,
    },
  }
}

// Effect: resolve or reuse-cache one fix, then classify
function routeForEntry(routes, entry, cached) {
  const releaseLine = entry.release_line ?? cached?.release_line
  const route = routes[`${entry.root_pr.owner}/${entry.root_pr.repo}`]?.[releaseLine]
  return route ? structuredClone(route) : null
}

function normalizeCached(cached, route, now) {
  return cached && route ? { ...cached, terminal: normalizeLegacyTerminalTargets(cached.terminal, route.terminal.targets, now) } : cached
}

async function processFix(entry, { repoRoot, topology, routes, config, deps, now, evidenceContext }) {
  const resolveFn = deps.resolveFn ?? ((args) => resolveFix(args))
  let cached = null
  try {
    cached = readState(repoRoot, entry.root_pr)
    const route = routeForEntry(routes, entry, cached)
    cached = normalizeCached(cached, route, now)
    const fix = isBuiltState(cached, topology, entry.root_pr, entry.release_line)
      ? cached
      : stickyTerminal(await resolveFn({ rootPr: entry.root_pr, topology, deps, releaseLine: entry.release_line, evidenceContext }), cached, now)
    const cls = classifyFix(fix, now, config.thresholds)
    const card = applyBuiltLifecycle({ key: entry.key ?? null, ...fix, ...cls }, cached, now)
    writeState(repoRoot, entry.root_pr, card)
    return card
  } catch (err) {
    // Keep the per-fix isolation (one broken fix must not crash the sweep), but log
    // to stderr so a systemic failure (e.g. gh auth expiry hitting every fix) is
    // distinguishable from one genuinely broken fix when running from a cron.
    console.error(`[fix-tracker] resolve failed for ${entry.key ?? JSON.stringify(entry.root_pr)}: ${err.message ?? err}`)
    return { ...cached, key: entry.key ?? null, rootPr: entry.root_pr, column: 'stalled', stall_reason: 'broken', error: String(err.message ?? err) }
  }
}

// Effect: JQL seed → registry; returns Queued cards for unresolved seeds
function seedFromJql(repoRoot, config, deps, now) {
  if (!config.jql) return []
  const jqlFn = deps.jqlFn ?? (() => ({ keys: [], error: null }))
  const botFn = deps.botFn ?? (() => [])
  const { keys, error } = jqlFn(config.jql)
  // JQL errors are advisory per spec §4 — never crash the sweep — but they must not
  // be silently discarded either; log for visibility.
  if (error) console.warn(`[fix-tracker] JQL seed query failed (advisory): ${error}`)
  const reg = mergeJqlSeed(loadRegistry(repoRoot), keys, now)
  writeJsonAtomic(registryPath(repoRoot), reg)
  const queued = []
  for (const e of reg.entries.filter((x) => x.source === 'jql' && !x.root_pr)) {
    try {
      const events = botFn(e.key)
      const merged = events.find((ev) => ev.action === 'merged' && ev.repo.startsWith('mstr-modules'))
      if (merged) {
        const [owner, repo] = merged.repo.split('/')
        addEntry(repoRoot, promoteQueued(e, { owner, repo, number: merged.number }))
      } else {
        queued.push({ key: e.key, queued: true, column: 'queued' })
      }
    } catch (err) {
      // A failing bot probe (e.g. jira-cli auth expiry) must not abort the whole
      // sweep before any fix resolves or snapshot.json is written (spec §9). Leave
      // the entry Queued and keep going.
      console.error(`[fix-tracker] bot probe failed for ${e.key}: ${err.message ?? err}`)
      queued.push({ key: e.key, queued: true, column: 'queued' })
    }
  }
  return queued
}

// Effect: one full pass over the registry → snapshot.json (atomic)
export async function runSweep({ repoRoot, topology, config, deps, now }) {
  const routes = compileRouteCatalog(topology)
  const queuedCards = seedFromJql(repoRoot, config, deps, now)
  const reg = loadRegistry(repoRoot)
  const active = reg.entries.filter((e) => e.root_pr)
  const evidenceContext = createResolverEvidenceContext({ deps, concurrency: 4 })
  const resolved = await mapConcurrent(active, 4, (entry) => processFix(entry, { repoRoot, topology, routes, config, deps, now, evidenceContext }))
  // F2 (spec §6 "Recently shipped" strip / §9 archive-on-sweep): a Built fix past
  // archiveDays moves off the active board into the archived strip; shouldArchive
  // is otherwise dead code and Built fixes never leave the board.
  const archived = resolved.filter((f) => shouldArchive(f, now, config.archiveDays))
  const fixes = resolved.filter((f) => !shouldArchive(f, now, config.archiveDays))
  const snapshot = { generated_at: now, fixes: [...fixes, ...queuedCards], archived }
  writeJsonAtomic(snapshotPath(repoRoot), snapshot)
  return snapshot
}
