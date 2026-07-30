// The spawn-time identity gate — the I/O edge over agentIdentity.mjs's pure
// verdict (BCIN-8194 annotation plan, Stage 5 step 4 / requirement 6).
//
// Stages 1-4 made a run's agent identity VISIBLE: the llm record carries
// `agent_name` and `model`, and the dashboard shows both. Visible is not the
// same as present — the 2026-07-28 pilot was perfectly legible and every one of
// its drafting calls was still anonymous. This gate is what turns "you can see
// it is missing" into "it cannot be missing", by refusing the dispatch instead
// of recording its absence.
//
// It runs BEFORE any manifest is written, so a run that would produce an
// unattributable llm record produces no record and no spawn at all.
import { collectAgentDeclarations, MODEL_FAMILY_ALIASES } from '../../../../../lib/run-trace/agentRegistry.mjs'
import { AGENT_IDENTITY_HALT, classifyAgentIdentity } from '../../../../../lib/run-trace/agentIdentity.mjs'

/**
 * Exit code 7. Codes 0-6 are already spoken for elsewhere in the pipeline —
 * see the exit-code map in SKILL.md, which this halt is registered in.
 */
export class AgentIdentityUnresolvedError extends Error {
  constructor(message) {
    super(message)
    this.name = 'AgentIdentityUnresolvedError'
    this.code = 7
  }
}

const REMEDY =
  'Fix by giving the dispatch an agentName from scripts/lib/spawn/agentNames.mjs, and by ' +
  'authoring .github/agents/<name>.agent.md with a `model:` of ' +
  `${MODEL_FAMILY_ALIASES.join(', ')} and mirroring it to .claude/agents/.`

/**
 * Throws `AgentIdentityUnresolvedError` unless EVERY agent about to be
 * dispatched names a definition that exists in both agent directories and pins
 * a model family alias.
 *
 * Reports all offenders at once rather than the first: phase 1 dispatches four
 * families in one manifest, and a gate that stops at the first failure costs an
 * operator one round trip per family.
 *
 * `repoRoot` is injectable so the gate's own tests can build a real temp
 * checkout instead of mocking the read the gate exists to perform.
 */
export function assertAgentIdentity(agents = [], { phaseId, repoRoot } = {}) {
  const options = repoRoot ? { repoRoot } : {}
  const refusals = agents
    .map((agent) => ({
      agent,
      verdict: classifyAgentIdentity({
        agentName: agent?.agentName,
        declarations: collectAgentDeclarations(agent?.agentName, options),
        modelAliases: MODEL_FAMILY_ALIASES,
      }),
    }))
    .filter(({ verdict }) => !verdict.ok)

  if (refusals.length === 0) return
  throw new AgentIdentityUnresolvedError(formatRefusals(phaseId, refusals))
}

function formatRefusals(phaseId, refusals) {
  const lines = refusals.map(({ agent, verdict }) =>
    `  - ${agent?.agentId ?? '<unnamed dispatch>'}: ${verdict.reason}`)
  return `${AGENT_IDENTITY_HALT}: ${refusals.length} agent(s) in ${phaseId ?? '<unknown phase>'} ` +
    `cannot be dispatched with a resolved identity:\n${lines.join('\n')}\n${REMEDY}`
}
