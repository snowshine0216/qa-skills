// shared_session units of one session for the backfill chooser (design-backfill.md T34, decision 8). Pure.
// A unit is a session part that pays several runs of one skill and no split between them: a shared overlap
// group, or a whole session with no usable run-cost row. task_id shared_session:<runtime>:<sessionId>, plus
// :<n> only when the session has several units; the host is the first run folder by path.
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const earliest = (values) => values.filter(Boolean).sort(byText)[0] ?? null
const latest = (values) => values.filter(Boolean).sort(byText).at(-1) ?? null

/** runDirs, skillOf (Map runDir → skill) → the one skill of all those runs, or null (unknown or cross-skill). */
export const unitSkill = (runDirs, skillOf) => {
  const skills = new Set(runDirs.map((d) => skillOf.get(d) ?? null))
  return skills.size === 1 && !skills.has(null) ? [...skills][0] : null
}

// The unit's time span: its runs' stamp windows of this session, else the session row's first/last times.
const spanOf = (runDirs, ctx) => {
  const windows = ctx.stampRuns.filter((r) => runDirs.includes(r.runDir))
  return {
    startedAt: earliest(windows.map((w) => w.startedAt)) ?? ctx.su?.facts.firstStartedAt ?? null,
    endedAt: latest(windows.map((w) => w.endedAt)) ?? ctx.su?.facts.lastEndedAt ?? null,
  }
}

const taskIdOf = (ctx, index, count) => `shared_session:${ctx.runtime}:${ctx.sessionId}${count > 1 ? `:${index + 1}` : ''}`

/** drafts [{ part, runDirs, usd, tokens, from }] of one-skill parts, ctx (session context) → numbered units. */
export const finishUnits = (drafts, ctx) => drafts.map((draft, index) => {
  const runDirs = [...draft.runDirs].sort(byText)
  return {
    skill: unitSkill(runDirs, ctx.skillOf), runtime: ctx.runtime, sessionId: ctx.sessionId, part: draft.part,
    taskId: taskIdOf(ctx, index, drafts.length), hostRunDir: runDirs[0], runDirs,
    usd: draft.usd, tokens: draft.tokens, model: ctx.su?.facts.primaryModel ?? null, ...spanOf(runDirs, ctx), from: draft.from,
  }
})
