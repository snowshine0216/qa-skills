// F1e (I/O edge, read-only): the carried open calls of `hand` re-resolved with the current resolver.
// Per earlier run folder, its gathered.json is read for the raws of those calls only (each file
// checked against its sha256); each case is re-extracted (reresolve.mjs) and its qa-test packet
// rebuilt from the re-resolved case. Anything missing (gathered.json, a saved console or spec file,
// the raw, the case) keeps the stored resolution and adds a warning: it never fails the run and
// never writes the earlier run.
import { runIdOfCaseId } from '../../../../../lib/qa-review/index.mjs'
import { buildPacket } from '../handoff/packets.mjs'
import { readGathered } from '../runstate/gatherStore.mjs'
import { freshCase, gapWarning, isRawOf, withFreshResolution } from './reresolve.mjs'

const keep = (item, reason) => ({
  item, warning: `hand: open call ${item.kase.caseId} keeps the resolution of ${runIdOfCaseId(item.kase.caseId)}: ${reason}`,
})

const refresh = (gathered, ctx) => (item) => {
  if (!gathered.ok) return keep(item, `saved sources unreadable (${gathered.errors[0]})`)
  const runId = runIdOfCaseId(item.kase.caseId)
  const got = freshCase(gathered.gathered.raws.find(isRawOf(item.kase)), item.kase, { runId, profile: ctx.profile })
  if (got.reason) return keep(item, got.reason)
  const kase = withFreshResolution(item.kase, got.fresh)
  const built = buildPacket(kase, ctx.gate, { runId, profile: ctx.profile, patterns: ctx.patterns, createdAt: ctx.createdAt })
  if (built.errors.length > 0) return keep(item, built.errors[0])
  return { item: { kase, packet: built.packet }, ...gapWarning(kase, runId, got.missing) }
}

const groupByFolder = (items, folderOf) => [...items.reduce((m, item) => {
  const folder = folderOf(item.kase.caseId)
  return new Map([...m, [folder, [...(m.get(folder) ?? []), item]]])
}, new Map())]

/**
 * @param {{ items: {kase, packet}[], folderOf: (caseId) => string, profile, patterns, createdAt, gate }} ctx
 * @returns {Promise<{ items: {kase, packet}[], warnings: string[] }>} items in the input order
 */
export const reresolveEarlier = async (ctx) => {
  const groups = groupByFolder(ctx.items, ctx.folderOf)
  const done = await Promise.all(groups.map(async ([folder, list]) => {
    const gathered = await readGathered(folder, { pick: (raw) => list.some((i) => isRawOf(i.kase)(raw)) })
    return list.map(refresh(gathered, ctx))
  }))
  const byItem = new Map(groups.flatMap(([, list], i) => list.map((item, j) => [item, done[i][j]])))
  const results = ctx.items.map((item) => byItem.get(item))
  return { items: results.map((r) => r.item), warnings: results.filter((r) => r.warning).map((r) => r.warning) }
}
