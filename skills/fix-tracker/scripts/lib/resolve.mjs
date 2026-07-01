// skills/fix-tracker/scripts/lib/resolve.mjs
import { parsePackageVersion, parseDiffDepBump, versionMatch, parseAutoBumpCommitMessage } from './discovery.mjs'
import { downstreamOf, manifestOf, packageOf, terminalFor, canonicalReleaseLine, branchFor } from './topology.mjs'

const shortName = (repoFull) => repoFull.split('/').pop()
const repoFull = (root) => `${root.owner}/${root.repo}`

// Effect: resolve the root PR into a version trail + terminal build detail
export function resolveFix({ rootPr, topology, deps }) {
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

  const terminal = resolveTerminal(hops, topology, releaseLine, jenkins)
  return { rootPr, release_line: releaseLine, hops, terminal, resolved_at: new Date().toISOString() }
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

function resolveTerminal(hops, topology, releaseLine, jenkins) {
  const wdHop = hops.find((h) => h.repo === topology.terminal.repo)
  const term = terminalFor(topology, releaseLine)
  const empty = { war: null, image: null, seen: false, since: null }
  if (!term || !wdHop || !wdHop.merged) return empty
  const commit = wdHop.downstream_change.ref
  const war = jenkins.findWarBuild(term.war_job, commit)
  // The image job's changeSet tracks artifacts_info, not web-dossier source, so it can't
  // be correlated by the web-dossier commit. Its APPLICATION_VERSION matches the war's, so
  // once the war build (and its version) is known, the image is found by that version. No
  // war → no known version → no image to look for yet.
  const image = war?.warVersion
    ? jenkins.findImageBuildByVersion(term.image_job, war.warVersion)
    : null
  // B6: `since` = the web-dossier bump's merged_at, so model.mjs can tell a stuck
  // build (bumped, no war/image result within autoStallHours) from one that's
  // simply still within its normal build window.
  return { war, image, seen: true, since: wdHop.merged_at }
}
