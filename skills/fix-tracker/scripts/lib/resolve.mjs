// skills/fix-tracker/scripts/lib/resolve.mjs
import { parsePackageVersion, parseDiffDepBump, versionMatch, parseAutoBumpCommitMessage } from './discovery.mjs'
import { downstreamOf, manifestOf, packageOf, terminalFor, canonicalReleaseLine, branchFor } from './topology.mjs'
import { compileRouteCatalog, routeFor } from './routing/routeCatalog.mjs'
import { resolvePropagation } from './propagation/resolvePropagation.mjs'
import { resolveContainment } from './containment/resolveContainment.mjs'
import { createJfrogManifests } from './artifacts/jfrogManifests.mjs'
import { createResolverEvidenceContext } from './resolve/context.mjs'

const shortName = (repoFull) => repoFull.split('/').pop()
const repoFull = (root) => `${root.owner}/${root.repo}`

// Effect: resolve the root PR into a version trail + terminal build detail
export async function resolveFix({ rootPr, topology, deps, evidenceContext }) {
  const routes = compileRouteCatalog(topology)
  if (routes[repoFull(rootPr)]) return resolveRouteFix({ rootPr, topology, deps, evidenceContext })
  if (!topology.modules?.[repoFull(rootPr)] && !topology.aggregators?.[repoFull(rootPr)]) {
    const rootView = await deps.github.prView(repoFull(rootPr), rootPr.number)
    return { rootPr, release_line: rootView.baseRefName, hops: [], terminal: { targets: [], seen: false, since: null }, unsupported_route: { repository: repoFull(rootPr), release_line: rootView.baseRefName }, resolved_at: new Date().toISOString() }
  }
  const { github, jenkins } = deps
  const rootRepo = repoFull(rootPr)
  const rootView = github.prView(rootRepo, rootPr.number)
  // Each repo may name the same conceptual release line differently (e.g.
  // react-object-browser's mainline is "next", not "m2021" — confirmed live). Resolve
  // to the canonical name once here so every downstream lookup can translate back to
  // that repo's own branch name via branchFor.
  const releaseLine = canonicalReleaseLine(topology, rootRepo, rootView.baseRefName)

  const rootHop = buildRootHop(rootRepo, rootPr.number, rootView, topology, github)
  const hops = [rootHop]

  let upstreamPkg = packageOf(topology, rootRepo)
  let upstreamVersion = rootHop.published_version
  let cursor = downstreamOf(topology, rootRepo)

  while (cursor) {
    const isTerminal = cursor.repo === topology.terminal.repo
    const hop = isTerminal
      ? terminalHop(cursor, upstreamPkg, upstreamVersion, releaseLine, github, topology)
      : aggregatorHop(cursor, upstreamPkg, upstreamVersion, releaseLine, github, topology)
    hops.push(hop)
    if (!hop.merged) break
    if (isTerminal) break
    upstreamPkg = cursor.package
    upstreamVersion = hop.published_version
    cursor = downstreamOf(topology, cursor.repo)
  }

  const terminal = resolveTerminal(hops, topology, releaseLine, jenkins, github)
  return { rootPr, release_line: releaseLine, hops, terminal, resolved_at: new Date().toISOString() }
}

export async function resolveRouteFix({ rootPr, topology, route: suppliedRoute, deps, evidenceContext }) {
  compileRouteCatalog(topology)
  const rootView = await deps.github.prView(repoFull(rootPr), rootPr.number)
  const route = suppliedRoute ?? routeFor(topology, repoFull(rootPr), rootView.baseRefName)
  if (!route) return { rootPr, release_line: rootView.baseRefName, hops: [], terminal: { targets: [], seen: false, since: null }, unsupported_route: { repository: repoFull(rootPr), release_line: rootView.baseRefName }, resolved_at: new Date().toISOString() }
  const releaseLine = route.release_line ?? rootView.baseRefName
  const artifactNames = route.propagation.manifests
  const manifests = deps.manifests ?? (route.propagation.kind === 'artifact-manifest-chain'
    ? createJfrogManifests({ repository: artifactNames.repository, artifacts: artifactNames }) : null)
  const routeManifests = manifests ? { ...manifests, artifacts: artifactNames } : manifests
  const initialContext = evidenceContext ?? createResolverEvidenceContext({ deps, manifests: routeManifests })
  const context = evidenceContext?.withManifests ? evidenceContext.withManifests(routeManifests) : initialContext
  const cachedDeps = context.deps
  const propagation = await resolvePropagation({ rootPr, route, releaseLine, rootView, deps: cachedDeps })
  if (!propagation.source) return { rootPr, release_line: releaseLine, route, hops: propagation.hops, terminal: { targets: route.terminal.targets.map((target) => ({ ...target, matches: [] })), seen: false, since: null }, resolved_at: new Date().toISOString() }
  const terminal = await resolveContainment({ source: propagation.source, targets: route.terminal.targets, deps: cachedDeps, concurrency: context.concurrency })
  return { rootPr, release_line: releaseLine, route, propagation: { terminal_source: propagation.source }, hops: propagation.hops, terminal, resolved_at: new Date().toISOString() }
}

function buildRootHop(repo, number, view, topology, github) {
  const manifest = manifestOf(topology, repo)
  const published = view.merged
    ? parsePackageVersion(github.fileAtRef(repo, manifest, view.mergeCommit))
    : null
  return {
    repo, kind: 'human', package: packageOf(topology, repo), published_version: published,
    downstream_change: { type: 'pr', ref: number, merged: view.merged, merged_at: view.mergedAt },
    merged: view.merged, merged_at: view.mergedAt,
  }
}

// A human aggregator hop (report-editor). B2 (Option A, version-match authority,
// symmetric with terminalHop): walk the aggregator manifest's commit history and, for
// each commit, inspect its diff for a dependency bump of the upstream package whose
// `to` equals the upstream published version. First match = the bump commit. No PR
// number is hardcoded or probed — the diff-based version-match is the sole authority.
// `kind` stays 'human' (a person authored/merged this hop) even though it is now
// located via commit history rather than a seeded PR number.
function aggregatorHop(cursor, upstreamPkg, upstreamVersion, releaseLine, github, topology) {
  const commits = github.commitsForPath(cursor.repo, cursor.manifest, branchFor(topology, cursor.repo, releaseLine))
  const hit = commits.find((c) => {
    const bump = parseDiffDepBump(github.commitDiff(cursor.repo, c.sha), upstreamPkg)
    return bump !== null && versionMatch(bump.to, upstreamVersion)
  })
  if (!hit) {
    return { repo: cursor.repo, kind: 'human', package: cursor.package, published_version: null,
      downstream_change: null, merged: false, merged_at: null }
  }
  const published = parsePackageVersion(github.fileAtRef(cursor.repo, cursor.manifest, hit.sha))
  return {
    repo: cursor.repo, kind: 'human', package: cursor.package, published_version: published,
    downstream_change: { type: 'commit', ref: hit.sha, merged: true, merged_at: hit.date },
    merged: true, merged_at: hit.date,
  }
}

// The automated terminal hop (web-dossier): found by the auto-bump commit whose `to`
// equals the upstream (report-editor) published version — version-match is the
// authority (spec §5.1.2), not "first bump-shaped commit in history".
function terminalHop(cursor, upstreamPkg, upstreamVersion, releaseLine, github, topology) {
  const commits = github.commitsForPath(cursor.repo, cursor.manifest, branchFor(topology, cursor.repo, releaseLine))
  const mod = shortName(upstreamPkg)
  const hit = commits.find((c) => {
    const b = parseAutoBumpCommitMessage(c.message, mod)
    return b !== null && versionMatch(b.to, upstreamVersion)
  })
  return {
    repo: cursor.repo, kind: 'automated', package: null,
    published_version: null,
    downstream_change: hit ? { type: 'commit', ref: hit.sha, merged: true, merged_at: hit.date } : null,
    merged: Boolean(hit), merged_at: hit?.date ?? null,
  }
}

function resolveTerminal(hops, topology, releaseLine, jenkins, github) {
  const wdHop = hops.find((h) => h.repo === topology.terminal.repo)
  const term = terminalFor(topology, releaseLine)
  const empty = { war: null, image: null, seen: false, since: null }
  if (!term || !wdHop || !wdHop.merged) return empty
  const commit = wdHop.downstream_change.ref

  // Retention fallback (BCIN-8897): Jenkins' build-discarder keeps only ~30 recent builds, so
  // the build that first carried the fix is often already gone when a sweep runs and changeSet
  // correlation misses it. The merge commit lives permanently in the branch, so a surviving
  // build whose built revision descends from it still contains the fix. `contains` is memoized
  // (compare calls are the expensive part, shared between the war and image scans) and the war
  // rows are fetched lazily so the primary changeSet/version path pays nothing.
  const canFallback = Boolean(jenkins.listWarBuilds && github?.commitContains)
  const containsCache = new Map()
  const contains = (sha) => {
    if (!sha || !canFallback) return false
    if (!containsCache.has(sha)) containsCache.set(sha, github.commitContains(topology.terminal.repo, commit, sha))
    return containsCache.get(sha)
  }
  let warRows = null
  const getWarRows = () => (warRows ??= (canFallback ? jenkins.listWarBuilds(term.war_job) : []))

  // War: precise changeSet match first; else the earliest SURVIVING build that contains the
  // merge commit by ancestry. warVersionSource stays the real version provenance; a separate
  // warCorrelation:'ancestry' marks that the build was located by descent, not changeSet.
  let war = jenkins.findWarBuild(term.war_job, commit)
  if (!war && canFallback) {
    const hit = getWarRows().find((r) => contains(r.gitSha))
    if (hit) war = { number: hit.number, result: hit.result, warVersion: hit.warVersion, warVersionSource: hit.warVersionSource, warCorrelation: 'ancestry' }
  }

  // Image: exact APPLICATION_VERSION match to the war's version first (the image job checks
  // out container-web-dossier, so it can't be correlated by the web-dossier commit at all).
  // If that image aged out, bridge version→version: the earliest surviving image whose version
  // equals a surviving war build that ancestry-confirms the fix still contains it.
  let image = war?.warVersion ? jenkins.findImageBuildByVersion(term.image_job, war.warVersion) : null
  if (!image && canFallback && jenkins.listImageBuilds) {
    const imgHit = jenkins.listImageBuilds(term.image_job).find((img) => {
      const w = getWarRows().find((r) => r.warVersion && r.warVersion === img.version)
      return w && contains(w.gitSha)
    })
    if (imgHit) {
      const detail = jenkins.findImageBuildByVersion(term.image_job, imgHit.version)
      if (detail) image = { ...detail, imageCorrelation: 'ancestry' }
    }
  }

  // B6: `since` = the web-dossier bump's merged_at, so model.mjs can tell a stuck build
  // (bumped, no war/image result within autoStallHours) from one still within its window.
  return { war: war ?? null, image: image ?? null, seen: true, since: wdHop.merged_at }
}
