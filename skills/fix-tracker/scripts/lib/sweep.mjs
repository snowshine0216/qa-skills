// skills/fix-tracker/scripts/lib/sweep.mjs
import { writeFileSync, mkdirSync, renameSync } from 'node:fs'
import { dirname } from 'node:path'
import { loadRegistry, readState, writeState, mergeJqlSeed, promoteQueued, addEntry, shouldArchive } from './registry.mjs'
import { snapshotPath, registryPath } from './paths.mjs'
import { classifyFix } from './model.mjs'
import { resolveFix } from './resolve.mjs'

function writeJsonAtomic(path, obj) {
  mkdirSync(dirname(path), { recursive: true })
  const tmp = `${path}.tmp`
  writeFileSync(tmp, `${JSON.stringify(obj, null, 2)}\n`)
  renameSync(tmp, path)
}

// Pure: is this cached state fully Built (skip re-resolve)?
function isBuiltState(state) {
  return state?.column === 'built'
}

// Pure: carry a previously-seen terminal war/image across a re-resolve. A non-Built fix is
// re-resolved every sweep, and Jenkins can discard the war/image build between sweeps
// (BCIN-8897 retention race), so the fresh resolve may return a null terminal for a build we
// already saw. A cached non-null war/image wins — this both prevents null-erasure and keeps
// the reported version stable (the first-seen build is canonical; no drift as builds age
// out). Fresh non-terminal fields (hops) and the fresh seen/since are kept as-is.
export function stickyTerminal(fresh, cached) {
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
function processFix(entry, { repoRoot, topology, config, deps, now }) {
  const resolveFn = deps.resolveFn ?? ((args) => resolveFix(args))
  try {
    const cached = readState(repoRoot, entry.root_pr)
    const fix = isBuiltState(cached)
      ? cached
      : stickyTerminal(resolveFn({ rootPr: entry.root_pr, topology, deps, releaseLine: entry.release_line }), cached)
    const cls = classifyFix(fix, now, config.thresholds)
    const card = { key: entry.key ?? null, ...fix, ...cls }
    writeState(repoRoot, entry.root_pr, card)
    return card
  } catch (err) {
    // Keep the per-fix isolation (one broken fix must not crash the sweep), but log
    // to stderr so a systemic failure (e.g. gh auth expiry hitting every fix) is
    // distinguishable from one genuinely broken fix when running from a cron.
    console.error(`[fix-tracker] resolve failed for ${entry.key ?? JSON.stringify(entry.root_pr)}: ${err.message ?? err}`)
    return { key: entry.key ?? null, rootPr: entry.root_pr, column: 'stalled', stall_reason: 'broken', error: String(err.message ?? err) }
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
export function runSweep({ repoRoot, topology, config, deps, now }) {
  const queuedCards = seedFromJql(repoRoot, config, deps, now)
  const reg = loadRegistry(repoRoot)
  const active = reg.entries.filter((e) => e.root_pr)
  const resolved = active.map((e) => processFix(e, { repoRoot, topology, config, deps, now }))
  // F2 (spec §6 "Recently shipped" strip / §9 archive-on-sweep): a Built fix past
  // archiveDays moves off the active board into the archived strip; shouldArchive
  // is otherwise dead code and Built fixes never leave the board.
  const archived = resolved.filter((f) => shouldArchive(f, now, config.archiveDays))
  const fixes = resolved.filter((f) => !shouldArchive(f, now, config.archiveDays))
  const snapshot = { generated_at: now, fixes: [...fixes, ...queuedCards], archived }
  writeJsonAtomic(snapshotPath(repoRoot), snapshot)
  return snapshot
}
