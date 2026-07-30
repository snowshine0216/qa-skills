// Pure: is this agent identity dispatchable?
//
// It lives beside agentRegistry.mjs because it gates exactly the inputs that
// make an llm record's `model` measurable. resolveAgentModel REPORTS what it
// found — `unnamed`, `unresolved`, `inherited`, `conflicted` — because a trace
// writer must never break a run. That honesty is what surfaced the 2026-07-28
// BCIN-8194 pilot's two annotations: every phase-1, phase-3, phase-4a, phase-4b
// and phase-6 call carried a null agent_name, and the definitions that did have
// one pinned dated model ids that nothing reconciled.
//
// This module turns those same four non-`declared` outcomes from a thing a
// reader can see afterwards into a thing a run cannot do. Same subject, opposite
// posture: the registry degrades, the gate refuses.
//
// It takes declarations rather than reading them, so the whole verdict is a
// value comparison with no disk in it — see assertAgentIdentity.mjs for the
// thin I/O edge that feeds it.

/** The halt this gate's callers throw, and the token an operator greps for. */
export const AGENT_IDENTITY_HALT = 'HALT_AGENT_IDENTITY_UNRESOLVED'

const OK = Object.freeze({ ok: true, reason: null })
const refuse = (reason) => ({ ok: false, reason })

const quoteList = (values) => values.join(', ')

// A family alias names a model FAMILY, so a run's record stays comparable to the
// next run's after the underlying snapshot rolls. A dated id records the week.
const aliasesFrom = (aliases) => quoteList(aliases)

/**
 * `{ ok, reason }` for one agent name and the declarations found for it.
 *
 * `declarations` is one entry per agent directory: `{ dir, present, model }`,
 * with `model: null` meaning "the file is there and declares nothing". Pass the
 * full list including absent directories — the mirror check needs to know which
 * one is missing, not merely that a count is short.
 *
 * The refusals are ordered from most to least fundamental, so the reason a
 * reader gets is the first thing they have to fix rather than a downstream
 * symptom of it.
 */
export function classifyAgentIdentity({ agentName, declarations = [], modelAliases = ['haiku', 'sonnet', 'opus'] } = {}) {
  const name = String(agentName ?? '').trim()
  if (!name) return refuse('no agentName was supplied, so there is no agent definition to dispatch or to derive a model from')

  const present = declarations.filter((entry) => entry.present)
  if (present.length === 0) return refuse(unresolvedReason(name, declarations))

  const absent = declarations.filter((entry) => !entry.present)
  if (absent.length > 0) return refuse(mirrorReason(name, present, absent))

  return classifyDeclaredModels(name, present, modelAliases)
}

// Every model the present directories declare must be the same one, non-null,
// and a family alias. Split out so classifyAgentIdentity stays a flat list of
// refusals rather than nesting three deep.
function classifyDeclaredModels(name, present, modelAliases) {
  const models = [...new Set(present.map((entry) => entry.model))]
  if (models.length > 1) return refuse(disagreementReason(name, present))

  const [model] = models
  if (model === null || model === undefined) {
    return refuse(`${name}.agent.md declares no \`model:\`, so the subagent would inherit the dispatching session's model, which nothing in this process can observe or record`)
  }
  if (!modelAliases.includes(model)) {
    return refuse(`${name}.agent.md declares "${model}", which is not one of the model family aliases (${aliasesFrom(modelAliases)}); a dated model id pins a snapshot and makes this run's cost incomparable to the next one's`)
  }
  return OK
}

const pathsOf = (name, entries) => entries.map(({ dir }) => `${dir}/${name}.agent.md`)

function unresolvedReason(name, declarations) {
  return `no agent definition found for "${name}" at ${quoteList(pathsOf(name, declarations))}`
}

function mirrorReason(name, present, absent) {
  return `"${name}" is declared at ${quoteList(pathsOf(name, present))} but is NOT mirrored to ` +
    `${quoteList(pathsOf(name, absent))}; which definition serves the call depends on SUBAGENT_RUNTIME, ` +
    'so a half-mirrored agent dispatches differently depending on a variable this process never sees'
}

function disagreementReason(name, present) {
  const parts = present.map(({ dir, model }) => (
    model === null || model === undefined
      ? `${dir}/${name}.agent.md declares no model`
      : `${dir}/${name}.agent.md declares "${model}"`
  ))
  return `agent definitions disagree (${quoteList(parts)}); the dispatch happens outside this process, ` +
    'so which model actually ran is not knowable from here'
}
