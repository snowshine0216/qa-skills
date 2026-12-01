// Nexus pin routes. admin-rest reaches an env inside the Library REST jar of
// the web-dossier image, as the Nexus build web-dossier pins in
// artifacts_info.json. workstation-homescreen-admin is pinned the same way by
// admin-hub, whose commit the web-dossier image records as a component; the
// route's gitRepo names the pinning repository. A Jenkins monitor bumps the pin ("admin-rest: from A to
// B"), about hourly. No GitHub source maps a build number to a commit, so the
// verdict rests on time: the pinned build was made from the branch head before
// the bump reached web-dossier.
//   merged after the bump              -> not-included (certain)
//   merged >= PIN_MARGIN_HOURS before  -> included (the newest build at bump time)
//   in between                         -> unknown
import { branchFromTag } from './images.mjs'
import { compareVersions } from './containerWalk.mjs'
import { unknown, componentFor } from './evidence.mjs'

export const PIN_MARGIN_HOURS = 6
export const PIN_FILE = 'artifacts_info.json'
const WEB_DOSSIER_REPO = 'mstr-kiai/web-dossier'
const repoName = (repoFull) => repoFull.split('/').pop()
const HISTORY_PAGES = 3
const PAGE_SIZE = 100
const EXACT = /^\d+(?:\.\d+)+$/
const HOUR_MS = 3_600_000

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function parseJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export function pinnedVersion(text, artifact) {
  const info = parseJson(text)
  if (!info) return { error: `${PIN_FILE} is not valid JSON` }
  const version = info.dependencies?.[artifact]?.nexus_info?.version
  if (!version) return { error: `${PIN_FILE} pins no ${artifact} version` }
  return EXACT.test(version) ? { version } : { error: `${artifact} pin "${version}" is not an exact version` }
}

// Commits come newest first; the first match is the bump that is still in force.
export function findPinBump(commits, artifact, version) {
  const bump = new RegExp(`${escapeRegExp(artifact)}: from (\\S+) to ${escapeRegExp(version)}(?![\\d.])`)
  const hit = commits.map((c) => ({ c, m: String(c.message ?? '').match(bump) })).find(({ m }) => m)
  return hit ? { ...hit.c, from: hit.m[1] } : null
}

// A bump back to an older build: the bump time then says nothing about when
// that build was made.
function rollbackProblem(bump, version) {
  if (!EXACT.test(bump.from) || compareVersions(bump.from, version) <= 0) return null
  return `the pin moved back from ${bump.from} to ${version}; the bump time does not date an older build`
}

export function pinVerdict({ mergedAt, bumpAt, marginHours = PIN_MARGIN_HOURS, pinner = 'web-dossier' }) {
  const lead = (Date.parse(bumpAt) - Date.parse(mergedAt)) / HOUR_MS
  if (Number.isNaN(lead)) return { verdict: 'unknown', reason: 'merge time or pin bump time unavailable' }
  if (lead < 0) return { verdict: 'not-included' }
  if (lead >= marginHours) return { verdict: 'included' }
  return {
    verdict: 'unknown',
    reason: `merged ${lead.toFixed(1)} h before the pinned build reached ${pinner} (margin ${marginHours} h); the build may predate the merge`,
  }
}

// Pages run newest first, so the first page with a match holds the bump in
// force; a short page is the end of the history.
function findBump(github, pinRepo, commit, artifact, version) {
  for (let page = 1; page <= HISTORY_PAGES; page += 1) {
    const commits = github.fileCommits(pinRepo, PIN_FILE, commit, page)
    const bump = findPinBump(commits, artifact, version)
    if (bump || commits.length < PAGE_SIZE) return bump
  }
  return null
}

// 'web-dossier <tag>', or 'admin-hub in web-dossier <tag>' for a component pinner.
function pinnerLabel(route, tag) {
  const name = repoName(route.gitRepo)
  return name === route.image ? `${route.image} ${tag}` : `${name} in ${route.image} ${tag}`
}

function branchProblem(merge, route, tag) {
  const pinned = branchFromTag(tag)
  if (!merge.baseRef || !pinned || merge.baseRef === pinned) return null
  return `PR merged into ${merge.baseRef}; ${pinnerLabel(route, tag)} pins ${pinned} builds of ${route.artifact}`
}

const pinnerEvidence = (route, commit) => ({
  ...(route.gitRepo === WEB_DOSSIER_REPO ? { webDossierCommit: commit } : {}),
  pinnedBy: route.gitRepo,
  pinnedByCommit: commit,
})

export async function evaluatePin({ route, merge, target, deps }) {
  const found = await componentFor(route.image, route.gitRepo, target)
  if (found.reason) return unknown('pin', found.reason)
  const problem = branchProblem(merge, route, found.evidence.tag)
  if (problem) return unknown('pin', problem)
  const pinner = repoName(route.gitRepo)
  const pin = pinnedVersion(deps.github.fileAtRef(route.gitRepo, PIN_FILE, found.commit), route.artifact)
  if (pin.error) return unknown('pin', pin.error)
  const bump = findBump(deps.github, route.gitRepo, found.commit, route.artifact, pin.version)
  if (!bump) {
    return unknown('pin', `no ${pinner} commit in the last ${HISTORY_PAGES * PAGE_SIZE} changes to ${PIN_FILE} bumps ${route.artifact} to ${pin.version}`)
  }
  const rollback = rollbackProblem(bump, pin.version)
  if (rollback) return unknown('pin', rollback)
  const { verdict, reason } = pinVerdict({ mergedAt: merge.mergedAt, bumpAt: bump.date, pinner })
  const evidence = {
    ...found.evidence,
    ...pinnerEvidence(route, found.commit),
    pinnedArtifact: route.artifact,
    pinnedVersion: pin.version,
    pinBumpCommit: bump.sha,
    pinBumpAt: bump.date,
    mergedAt: merge.mergedAt,
    marginHours: PIN_MARGIN_HOURS,
  }
  return { method: 'pin', verdict, evidence, ...(reason ? { reason } : {}) }
}
