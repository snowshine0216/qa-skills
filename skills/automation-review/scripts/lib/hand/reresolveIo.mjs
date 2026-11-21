// F1e (I/O edge): the carried open calls of `hand` re-resolved with the current resolver.
// Per earlier run folder, its gathered.json is read for the raws of those calls only (each file
// checked against its sha256); a URL-helper page object that run did not save is read from the test
// repo at the case's commit (reresolveSources.mjs, read-only); each case is re-extracted
// (reresolve.mjs) and its qa-test packet rebuilt from the re-resolved case; the spec files it used
// are saved into THIS run's evidence with their sha256. Anything missing (gathered.json, a saved
// console or spec file, the raw, the case) keeps the stored resolution and adds a warning: it never
// fails the run and never writes the earlier run.
import { runIdOfCaseId } from '../../../../../lib/qa-review/index.mjs'
import { buildPacket } from '../handoff/packets.mjs'
import { readGathered } from '../runstate/gatherStore.mjs'
import { freshCase, gapWarning, isRawOf, withFreshResolution } from './reresolve.mjs'
import { saveSources, sourceEntries, supplementRaw } from './reresolveSources.mjs'

const keep = (item, reason) => ({
  item, warning: `hand: open call ${item.kase.caseId} keeps the resolution of ${runIdOfCaseId(item.kase.caseId)}: ${reason}`,
})

const refresh = (gathered, ctx) => (item) => {
  if (!gathered.ok) return keep(item, `saved sources unreadable (${gathered.errors[0]})`)
  const runId = runIdOfCaseId(item.kase.caseId)
  const raw = gathered.raws.find(isRawOf(item.kase))
  const got = freshCase(raw, item.kase, { runId, profile: ctx.profile })
  if (got.reason) return keep(item, got.reason)
  const kase = withFreshResolution(item.kase, got.fresh)
  const built = buildPacket(kase, ctx.gate, { runId, profile: ctx.profile, patterns: ctx.patterns, createdAt: ctx.createdAt })
  if (built.errors.length > 0) return keep(item, built.errors[0])
  return { item: { kase, packet: built.packet }, entries: sourceEntries(raw, runId), ...gapWarning(kase, runId, got.missing) }
}

const groupByFolder = (items, folderOf) => [...items.reduce((m, item) => {
  const folder = folderOf(item.kase.caseId)
  return new Map([...m, [folder, [...(m.get(folder) ?? []), item]]])
}, new Map())]

const readFolder = async (folder, list, ctx) => {
  const read = await readGathered(folder, { pick: (raw) => list.some((i) => isRawOf(i.kase)(raw)) })
  if (!read.ok) return read
  const specRoot = ctx.profile.testRepo.specRoot
  return { ok: true, raws: await Promise.all(read.gathered.raws.map((raw) => supplementRaw(raw, { git: ctx.git, specRoot }))) }
}

/**
 * @param {{ items: {kase, packet}[], folderOf: (caseId) => string, runDir, git?, profile, patterns, createdAt, gate }} ctx
 * @returns {Promise<{ items: {kase, packet}[], warnings: string[], sources: { file, sha256, from }[] }>} items in the input order
 */
export const reresolveEarlier = async (ctx) => {
  const groups = groupByFolder(ctx.items, ctx.folderOf)
  const done = await Promise.all(groups.map(async ([folder, list]) => list.map(refresh(await readFolder(folder, list, ctx), ctx))))
  const byItem = new Map(groups.flatMap(([, list], i) => list.map((item, j) => [item, done[i][j]])))
  const results = ctx.items.map((item) => byItem.get(item))
  const saved = await saveSources(ctx.runDir, results.flatMap((r) => r.entries ?? []))
  return {
    items: results.map((r) => r.item),
    warnings: [...results.filter((r) => r.warning).map((r) => r.warning), ...saved.warnings],
    sources: saved.sources,
  }
}
