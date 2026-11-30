// readCodexSessionUsage: one Codex session's own usage, for a skill's end step, in the readSessionUsage shape
// ({ main, subagents, active, thinkingEffort, sessionModel }) so the same clip, slice and step code prices a Codex
// run as it prices a Claude one. Read-only I/O at the edge: rollouts are located by session id under CODEX_HOME
// (codexFiles.mjs) and reduced by the pure codexTranscript.mjs reducers; only timestamps, model ids, token
// counts, active spans and the child's task text leave.
import { codexHomeOf, locateCodexSession } from './codexFiles.mjs'
import { codexActiveOf, codexTaskOf, codexUsageOf, ownedRecords } from './codexTranscript.mjs'
import { sessionModelOf } from './sessionModel.mjs'
import { joinEfforts, thinkingEffortOf } from './thinkingEffort.mjs'

const NO_TRANSCRIPT = Object.freeze({ transcriptFound: false, reason: 'NO_TRANSCRIPT' })

const partOf = (located, isChild) => {
  const records = ownedRecords(located.records ?? [], isChild, located.metaAt)
  const lines = records.map((record) => JSON.stringify(record))
  return {
    id: located.id, agentType: located.meta?.agent_role ?? null, task: isChild ? codexTaskOf(records) : null,
    usage: codexUsageOf(records), active: codexActiveOf(records), effort: thinkingEffortOf(lines), model: sessionModelOf(lines),
  }
}

/** → { transcriptFound: true, main, subagents: [{ id, agentType, usage, task }], active, thinkingEffort, sessionModel } or NO_TRANSCRIPT. */
export const readCodexSessionUsage = ({ sessionId, codexHome = codexHomeOf(process.env) } = {}) => {
  const located = locateCodexSession({ sessionId, codexHome })
  if (!located) return NO_TRANSCRIPT
  const main = partOf(located, false)
  const children = located.children.map((child) => partOf(child, true))
  return {
    transcriptFound: true, main: main.usage,
    subagents: children.map(({ id, agentType, usage, task }) => ({ id, agentType, usage, task })),
    active: { main: main.active, subagents: children.map((child) => child.active) },
    thinkingEffort: joinEfforts([main.effort, ...children.map((child) => child.effort)]),
    sessionModel: main.model ?? children.map((child) => child.model).find(Boolean) ?? null,
  }
}
