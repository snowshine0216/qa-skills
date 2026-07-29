// One-time migration planner — PURE. Decides where each existing flat run
// directory lands under <feature>/runs/<run-id>/. No I/O; migrate.mjs applies it.
//
// The delicate case is the two pairs that share BOTH run_key and started_at:
//
//   BCED-4819 / BCED-4819-pre-rerun-backup        29ec4c98  2026-05-26T04:45:05.112Z
//   BCIN-8337 / BCIN-8337.legacy-20260712-r1      52d8abcd  2026-07-12T02:46:42.760Z
//
// Those are not two runs with a colliding key. They are ONE run record,
// snapshotted mid-flight and continued — the visible symptom of runStateIO
// inheriting run_key and started_at from an existing task.json. So the planner
// neither merges them (that would destroy a snapshot) nor calls them two runs
// (that would invent history). It gives them ONE base run id, distinguishes the
// snapshots by revision suffix, and reports the group explicitly.
import { formatRunId, withRevision } from './runId.mjs'

const FEATURE_KEY_RE = /^([A-Z][A-Z0-9]*-\d+)/

function featureKeyOf(name) {
  const match = FEATURE_KEY_RE.exec(String(name ?? ''))
  return match ? match[1] : ''
}

// A directory with no run.json — or one whose identity fields are unusable —
// cannot be given a timestamped id without inventing one, so it keeps its own
// name and says where that name came from.
//
// `idReason` names WHICH field was missing, and it is not decoration. Every one
// of qa-browser-test's 20 directories takes this fallback, but not for the
// reason the CLI used to print: its run.json exists and carries started_at, and
// what it lacks is a run_key (its run_id is the Jira key). A blanket "no
// run.json" message sends the next reader to a file that is present and healthy.
const FALLBACK_ID_REASONS = [
  'no_run_json',
  'unreadable_run_json',
  'no_run_key',
  'no_started_at',
  'unformattable_started_at',
]

function fallbackReason(entry) {
  // Ahead of the missing-field ladder below, because an unreadable run.json
  // leaves every field null and the ladder would then blame whichever one it
  // reaches first — reporting a file nobody could open as a file missing a
  // run_key.
  if (entry.runJsonReadFailure) return 'unreadable_run_json'
  if (!entry.hasRunJson) return 'no_run_json'
  if (!entry.runKey) return 'no_run_key'
  if (!entry.startedAt) return 'no_started_at'
  return 'unformattable_started_at'
}

function identityOf(entry) {
  if (entry.hasRunJson && entry.runKey && entry.startedAt) {
    try {
      return { runId: formatRunId(entry.startedAt, entry.runKey), idSource: 'run_json', idReason: null }
    } catch {
      // fall through to the directory-name id — the timestamp is present but unusable
    }
  }
  return { runId: `legacy-${entry.name}`, idSource: 'directory_name', idReason: fallbackReason(entry) }
}

export { FALLBACK_ID_REASONS }

// The CONTINUED snapshot is the primary, unsuffixed one: it is the record the
// run actually ended on. Later finalized_at wins; an unfinalized member sorts
// last; name breaks a remaining tie so the plan is deterministic.
function orderSnapshots(members) {
  return [...members].sort((a, b) => {
    if (a.finalizedAt !== b.finalizedAt) {
      if (!a.finalizedAt) return 1
      if (!b.finalizedAt) return -1
      return a.finalizedAt < b.finalizedAt ? 1 : -1
    }
    return a.name < b.name ? -1 : 1
  })
}

function groupKey(feature, runId) {
  return `${feature}::${runId}`
}

function collectGroups(entries) {
  const groups = new Map()
  for (const entry of entries) {
    const feature = featureKeyOf(entry.name)
    const { runId, idSource, idReason } = identityOf(entry)
    const key = groupKey(feature, runId)
    const member = { ...entry, feature, baseRunId: runId, idSource, idReason, finalizedAt: entry.finalizedAt ?? null }
    groups.set(key, [...(groups.get(key) ?? []), member])
  }
  return groups
}

function sameIdentityAcross(members) {
  const first = members[0]
  return members.every((m) => m.runKey === first.runKey && m.startedAt === first.startedAt)
}

function expandGroup(members) {
  return orderSnapshots(members).map((member, index) => ({
    from: member.name,
    feature: member.feature,
    runId: withRevision(member.baseRunId, index + 1),
    to: `${member.feature}/runs/${withRevision(member.baseRunId, index + 1)}`,
    idSource: member.idSource,
    idReason: member.idReason ?? null,
    runKey: member.runKey ?? null,
    startedAt: member.startedAt ?? null,
    finalizedAt: member.finalizedAt,
    snapshotOf: members.length > 1 ? member.baseRunId : null,
  }))
}

function buildSnapshotGroup(members, moves) {
  const first = orderSnapshots(members)[0]
  return {
    feature: first.feature,
    runId: first.baseRunId,
    runKey: first.runKey ?? null,
    startedAt: first.startedAt ?? null,
    sameIdentity: sameIdentityAcross(members),
    note: 'ONE run record, snapshotted mid-flight and continued — not two runs.',
    members: moves.map((move) => ({ from: move.from, runId: move.runId, finalizedAt: move.finalizedAt })),
  }
}

// Only finalized runs may become `latest`; an in-flight or un-finalizable
// directory must never be what a read consumer lands on.
function buildLatestPointers(moves) {
  const newest = new Map()
  for (const move of moves) {
    if (!move.finalizedAt) continue
    const current = newest.get(move.feature)
    if (!current || move.finalizedAt > current.finalizedAt) newest.set(move.feature, move)
  }
  return [...newest.values()]
    .map((move) => ({ feature: move.feature, runId: move.runId }))
    .sort((a, b) => (a.feature < b.feature ? -1 : 1))
}

export function planMigration(entries = []) {
  const skipped = []
  const migratable = []

  for (const entry of entries) {
    if (entry.alreadyMigrated) skipped.push({ name: entry.name, reason: 'already_migrated' })
    else if (!featureKeyOf(entry.name)) skipped.push({ name: entry.name, reason: 'not_a_feature_key' })
    else migratable.push(entry)
  }

  const moves = []
  const snapshotGroups = []
  for (const members of collectGroups(migratable).values()) {
    const expanded = expandGroup(members)
    moves.push(...expanded)
    if (members.length > 1) snapshotGroups.push(buildSnapshotGroup(members, expanded))
  }

  const byName = (a, b) => (a.name < b.name ? -1 : 1)
  return {
    moves: moves.sort((a, b) => (a.from < b.from ? -1 : 1)),
    snapshotGroups: snapshotGroups.sort((a, b) => (a.feature < b.feature ? -1 : 1)),
    skipped: skipped.sort(byName),
    latestPointers: buildLatestPointers(moves),
  }
}
