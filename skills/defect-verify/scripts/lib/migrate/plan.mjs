// Pure migration planner: an injected snapshot of source trees -> the list of moves (SPEC "Migration rules").
import { basename, join } from 'node:path'

export const MIGRATION_KEYS = Object.freeze([
  'BCVE-11754', 'BCVE-11755', 'BCVE-11757', 'BCVE-11760', 'BCVE-11761', 'BCVE-11800', 'BCVE-11817',
])
export const KEY_RE = /^[A-Z][A-Z0-9]+-\d+$/

const JIRA_BOT_SUFFIX = '-jira-bot'
const TC_PNG_RE = /^tc-.*\.png$/

const pad = (n) => String(n).padStart(2, '0')

export const utcStamp = (ms) => {
  const d = new Date(ms)
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}Z`
}

const compareStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const toFile = (entry, fromRel, toRel = fromRel) => ({ fromRel, toRel, size: entry.size, mtimeMs: entry.mtimeMs })
const sortFiles = (files) => [...files].sort((a, b) => compareStr(a.fromRel, b.fromRel))
const rttRoot = (root) => join(root, 'output', 'rtt-verify')
const destRoot = (mainRoot) => join(mainRoot, 'output', 'defect-verify')

const classifyRttEntry = (root, entry) => {
  const [key, run, ...rest] = entry.rel.split('/')
  if (!KEY_RE.test(key)) return { ignored: { path: join(root, key), reason: 'not a KEY folder' } }
  if (rest.length === 0) return { ignored: { path: join(root, entry.rel), reason: 'loose file' } }
  return { key, run, file: toFile(entry, rest.join('/')) }
}

// Groups one rtt-verify tree into runs ({ key, run, from, files }) plus ignored paths.
const groupRttRuns = (root, entries = []) => {
  const classified = entries.map((entry) => classifyRttEntry(root, entry))
  const groups = Object.groupBy(classified.filter((c) => !c.ignored), (c) => `${c.key}/${c.run}`)
  const runs = Object.values(groups).map((items) => ({
    key: items[0].key,
    run: items[0].run,
    from: join(root, items[0].key, items[0].run),
    files: sortFiles(items.map((c) => c.file)),
  }))
  return { root, runs, ignored: classified.filter((c) => c.ignored).map((c) => c.ignored) }
}

const qaRunMove = (qaRunsRoot, dest, trees) => (key) => {
  const from = join(qaRunsRoot, key)
  const entries = trees[from] ?? []
  if (entries.length === 0) return []
  const oldest = Math.min(...entries.map((e) => e.mtimeMs))
  const toRel = (rel) => (!rel.includes('/') && TC_PNG_RE.test(rel) ? `screenshots/${rel}` : rel)
  const files = sortFiles(entries.map((e) => toFile(e, e.rel, toRel(e.rel))))
  return [{ id: `qa-runs/${key}`, key, from, to: join(dest, key, `${utcStamp(oldest)}-claude`), files }]
}

const asIsMove = (id, run, dest) => ({ id, key: run.key, from: run.from, to: join(dest, run.key, run.run), files: run.files })

const worktreeMove = (label, dest, qaDestByKey) => (run) => {
  const id = `wt/${label}/${run.key}/${run.run}`
  const merge = run.run.endsWith(JIRA_BOT_SUFFIX) && MIGRATION_KEYS.includes(run.key) && qaDestByKey[run.key]
  return merge ? { ...asIsMove(id, run, dest), to: qaDestByKey[run.key] } : asIsMove(id, run, dest)
}

const dirsBetween = (from, rel) =>
  rel.split('/').slice(0, -1).map((_, i, segs) => join(from, ...segs.slice(0, i + 1)))

const moveDirs = (move) => [move.from, ...move.files.flatMap((f) => dirsBetween(move.from, f.fromRel))]

const depth = (p) => p.split('/').length
const deepestFirst = (dirs) => [...new Set(dirs)].sort((a, b) => depth(b) - depth(a) || compareStr(a, b))

const byId = (a, b) => compareStr(a.id, b.id)
const stripKey = ({ key, ...move }) => move

const rttRemovals = (group, moves) =>
  moves.length === 0 ? [] : [group.root, ...moves.flatMap((m) => [join(group.root, m.key), ...moveDirs(m)])]

const rttGroupMoves = (group, toMove) => group.runs.map(toMove).sort(byId)

export const planMigration = ({ mainRoot, worktreeRoots = [], qaRunsRoot, trees = {} }) => {
  const dest = destRoot(mainRoot)
  const qaMoves = MIGRATION_KEYS.flatMap(qaRunMove(qaRunsRoot, dest, trees))
  const qaDestByKey = Object.fromEntries(qaMoves.map((m) => [m.key, m.to]))
  const mainGroup = groupRttRuns(rttRoot(mainRoot), trees[rttRoot(mainRoot)])
  const mainMoves = rttGroupMoves(mainGroup, (run) => asIsMove(`main/${run.key}/${run.run}`, run, dest))
  const wtParts = worktreeRoots.filter((wt) => wt !== mainRoot).map((wt) => {
    const group = groupRttRuns(rttRoot(wt), trees[rttRoot(wt)])
    return { group, moves: rttGroupMoves(group, worktreeMove(basename(wt), dest, qaDestByKey)) }
  })
  const parts = [{ group: mainGroup, moves: mainMoves }, ...wtParts]
  const removeIfEmpty = deepestFirst([
    ...parts.flatMap((p) => rttRemovals(p.group, p.moves)),
    ...qaMoves.flatMap(moveDirs),
  ])
  const ignored = parts.flatMap((p) => p.group.ignored)
  const uniqueIgnored = [...new Map(ignored.map((i) => [i.path, i])).values()].sort((a, b) => compareStr(a.path, b.path))
  const moves = [...mainMoves, ...qaMoves, ...wtParts.flatMap((p) => p.moves)].map(stripKey)
  return { mainRoot, moves, removeIfEmpty, ignored: uniqueIgnored }
}
