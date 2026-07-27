// Pure facade-routed-import analysis for the qa-plan-orchestrator dependency
// ratchet. No I/O — everything here operates on the module records
// inventory.mjs's buildModuleRecord already produces (each carrying
// `importedBindings` and `exportBindings` from facadeImportExtraction.mjs)
// plus importGraph.mjs's resolveSpecifier, reused as-is rather than
// reimplementing specifier resolution.
//
// A "facade-routed import" is a static import of a name whose immediate
// source module does not physically declare it, but only re-exports it
// (directly, via `export * from`, or via `export * as ns from`) from some
// other in-scope module. resolveImportedNamePhysicalHome walks that chain —
// checking the physical declaration FIRST at every hop, so a name that is
// both re-exported and physically declared in the very same module resolves
// to that module's own physical declaration, never chasing the re-export —
// and follows `export * from` through as many hops as the chain actually has
// (bounded by a visited-set cycle guard, not a hardcoded depth). A chain that
// never reaches a physical declaration is reported as UNRESOLVABLE rather than
// silently treated as clean.
//
// Namespace imports (`import * as ns from '...'`) name no single binding to
// trace a physical home for — the whole module is the import's target — so
// they are skipped entirely rather than reported as either clean or facade.
//
// A re-export chain hop can legitimately step OUTSIDE this ratchet's
// production scope (`skills/qa-plan-orchestrator/scripts/**`) — e.g.
// workflowState.mjs re-exports `readJson`/`writeJson`/`fileExists` from the
// repo-shared `lib/json-io.mjs`. That is exactly the shape of facade the team
// already fixed once (artifactLookup.mjs -> lib/json-io.mjs, Batch 4): a real,
// actionable physical home this ratchet simply has no module record for. Such
// a hop resolves via resolveRelativeSpecifierPath (ignores scope) and, when
// the target isn't one of `factsByPath`'s in-scope modules, is treated as a
// TERMINAL physical home rather than unresolvable — we cannot see further,
// but we are not pretending the name is un-locatable either. Only a truly
// external specifier (bare package, node: builtin) is unresolvable.

import { resolveSpecifier, resolveRelativeSpecifierPath } from './importGraph.mjs'
import { diffFindings } from './graphAnalysis.mjs'
import { QPO_SCOPE } from './scopes.mjs'

/**
 * Pure. Resolves `name` as imported from `modulePath` against `factsByPath`
 * (a Map of repo-relative path -> that module's `exportBindings` shape:
 * `{ physicalNames, namedReexports, starReexports, namespaceReexports }`).
 * Returns one of:
 *   { kind: 'physical', path }             — name is genuinely declared here
 *   { kind: 'reexport-namespace', path }   — forwarded via export * as ns
 *   { kind: 'unresolvable', reason, chain } — chain exhausted; never silent
 */
export function resolveImportedNamePhysicalHome(name, modulePath, factsByPath, visited = []) {
  if (visited.includes(modulePath)) return unresolvable('cycle', visited, modulePath)
  const facts = factsByPath.get(modulePath)
  if (!facts) return unresolvable('missing-module', visited, modulePath)
  if (facts.physicalNames.includes(name)) return { kind: 'physical', path: modulePath }

  const nextVisited = [...visited, modulePath]
  const named = facts.namedReexports.find((r) => r.exportedName === name)
  if (named) return resolveViaNamed(named, modulePath, factsByPath, nextVisited)

  const viaStar = resolveViaStars(name, facts.starReexports, modulePath, factsByPath, nextVisited)
  if (viaStar) return viaStar

  const namespaced = facts.namespaceReexports.find((r) => r.exportedName === name)
  if (namespaced) return resolveViaNamespace(namespaced, modulePath, factsByPath, nextVisited)

  return unresolvable('name-not-found', visited, modulePath)
}

// Resolves a re-export hop's `from` specifier ignoring production scope (a
// legitimate hop can leave it), returning either the next module to keep
// resolving in (still in scope), a terminal 'physical' result (resolved but
// outside scope — a real path this ratchet has no record for), or null for a
// genuinely external specifier (bare package, node: builtin).
function nextHop(specifier, modulePath, factsByPath) {
  const target = resolveRelativeSpecifierPath(modulePath, specifier)
  if (target === null) return { external: true }
  if (!factsByPath.has(target)) return { terminal: { kind: 'physical', path: target } }
  return { target }
}

function resolveViaNamed(named, modulePath, factsByPath, visited) {
  const hop = nextHop(named.from, modulePath, factsByPath)
  if (hop.external) return unresolvable('external-target', visited, modulePath)
  if (hop.terminal) return hop.terminal
  return resolveImportedNamePhysicalHome(named.importedName, hop.target, factsByPath, visited)
}

// Tries every `export * from` candidate (sorted for determinism) and prefers
// the first one that actually resolves the name. If NONE do, the specific
// failure reason (e.g. 'cycle') from whichever candidate was actually
// attempted is still returned — rather than discarding it and letting the
// caller manufacture a generic 'name-not-found', which would silently hide
// that a hop WAS tried and failed for a real reason. Returns null only when
// there was nothing in-scope to attempt at all (every candidate external).
function resolveViaStars(name, starFroms, modulePath, factsByPath, visited) {
  const attempts = [...starFroms].sort().map((from) => attemptStarHop(name, from, modulePath, factsByPath, visited))
  return attempts.find((r) => r && r.kind !== 'unresolvable') ?? attempts.find((r) => r) ?? null
}

function attemptStarHop(name, from, modulePath, factsByPath, visited) {
  const hop = nextHop(from, modulePath, factsByPath)
  if (hop.external) return null
  if (hop.terminal) return hop.terminal
  return resolveImportedNamePhysicalHome(name, hop.target, factsByPath, visited)
}

function resolveViaNamespace(namespaced, modulePath, factsByPath, visited) {
  const hop = nextHop(namespaced.from, modulePath, factsByPath)
  if (hop.external) return unresolvable('external-target', visited, modulePath)
  return hop.terminal ?? { kind: 'reexport-namespace', path: hop.target }
}

const unresolvable = (reason, visited, modulePath) => ({ kind: 'unresolvable', reason, chain: [...visited, modulePath] })

/**
 * Pure. Derives facade-routed-import findings across every in-scope module.
 * `modules` is inventory.mjs's `buildInventory(...).modules` (or any array of
 * records shaped `{ path, importedBindings, exportBindings }`). Namespace
 * imports and out-of-scope/external import sources are skipped. Returns
 * `{ facadeRoutedImports, unresolvableChains }`, both sorted by file/line/name.
 */
export function deriveFacadeFindings(modules, scope = QPO_SCOPE) {
  const factsByPath = new Map(modules.map((m) => [m.path, m.exportBindings]))
  const classified = modules.flatMap((m) => analyzeModuleImports(m, factsByPath, scope))
  return {
    facadeRoutedImports: classified.filter((c) => c.type === 'facade').map(stripType).sort(compareFindings),
    unresolvableChains: classified.filter((c) => c.type === 'unresolvable').map(stripType).sort(compareFindings),
  }
}

function analyzeModuleImports(module, factsByPath, scope) {
  return module.importedBindings
    .filter((b) => b.kind !== 'namespace')
    .flatMap((binding) => analyzeBinding(module.path, binding, factsByPath, scope))
}

function analyzeBinding(fromPath, binding, factsByPath, scope) {
  const target = resolveSpecifier(fromPath, binding.source, scope)
  if (!target) return [] // external or out-of-scope target: nothing to check
  const resolution = resolveImportedNamePhysicalHome(binding.imported, target, factsByPath)
  const base = { file: fromPath, line: binding.line, name: binding.imported, importedFrom: target }
  if (resolution.kind === 'unresolvable') return [{ type: 'unresolvable', ...base, reason: resolution.reason }]
  if (resolution.kind === 'reexport-namespace' && resolution.path !== target) {
    return [{ type: 'facade', ...base, physicalHome: resolution.path }]
  }
  if (resolution.kind === 'physical' && resolution.path !== target) {
    return [{ type: 'facade', ...base, physicalHome: resolution.path }]
  }
  return []
}

const stripType = ({ type, ...rest }) => rest

function compareFindings(a, b) {
  if (a.file !== b.file) return a.file < b.file ? -1 : 1
  if (a.line !== b.line) return a.line - b.line
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0
}

/**
 * Pure. Compares a facade-routed-imports baseline list against the current
 * list, reusing graphAnalysis.mjs's generic by-value diff (the same shape
 * cycles/reverseDeps already use — a facade-routed import doesn't "grow",
 * it either exists or it doesn't). `ok` is false only when something NEW
 * appeared; a resolved (fixed) entry is reported for pruning, never a failure.
 */
export function compareFacadeToBaseline(baselineList = [], currentList = []) {
  const diff = diffFindings(baselineList, currentList)
  return { ok: diff.added.length === 0, added: diff.added, removed: diff.removed }
}
