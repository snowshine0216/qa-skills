const bullets = (rows) => rows.map((row) => `- ${row}`).join('\n')

const alternativeRows = (charter) => charter.alternatives
  .map((row) => `- **${row.id}:** ${row.explanation}`).join('\n')

const actionRows = (charter) => charter.allowed_actions.map((action) =>
  `- **${action.id}** (${action.cost_seconds}s): ${action.description}; distinguishes ${action.distinguishes.join(', ')}`)
  .join('\n')

const leaseLine = (lease) => `${lease.lease_id}; fixture ${lease.fixture_id}; account ${lease.account}; reset epoch ${lease.reset_epoch}`

const safeRunDir = (value) => typeof value === 'string'
  && /^\/[A-Za-z0-9/._:-]+$/.test(value)
const exactIdentity = (charter, context) => safeRunDir(context?.runDir)
  && /^aux-[a-f0-9]{64}$/.test(charter?.charter_id ?? '')
  && typeof charter?.run_id === 'string' && charter.run_id.length > 0
  && Number.isInteger(context?.generation) && context.generation >= 1
  && context.generation === charter?.generation

function executorProtocol(charter, context) {
  if (!exactIdentity(charter, context)) {
    return `## STOP_SAFE

Executor run, charter, or generation authority is unavailable. Perform no browser command,
consume no permit, publish no evidence, and claim no planned coverage credit.`
  }
  const attemptRoot = `${context.runDir}/auxiliary/${charter.charter_id}/attempts/${context.generation}`
  const actionPath = `${attemptRoot}/actions/action-<permit-sequence>.json`
  return `## Receipted browser action protocol

All browser commands, including observations, must use the receipted gateway; before every action:

1. Write a checkpoint JSON document and invoke \`record-checkpoint ${context.runDir} --checkpoint-file ${attemptRoot}/checkpoint-<sequence>.json\`.
2. Read the parent-owned \`${attemptRoot}/control_response.json\`. Continue only when its current
   generation decision explicitly permits the action. On \`stop_safe\`, stop immediately.
3. Create a new attempt-scoped file at \`${actionPath}\` containing exactly one JSON argv array
   for that single command, for example \`["snapshot"]\`. Never reuse an argv file.
4. Invoke \`run-exploration-action ${context.runDir} --aux-id ${charter.charter_id} --generation ${context.generation} --action-argv-file ${actionPath}\`.

The gateway receipt is required for every command. There are at most 12 permits. Refuse action 13,
any action after the reservation deadline, or any action not authorized by the current control
response. Browser tools and scripted evaluation must never be invoked directly. Exploration gives
no planned coverage credit, planned verdict, or denominator change.`
}

const charterHeader = (charter) => `# Evidence-backed exploration charter

This is a proposal for a bounded causal experiment. It grants no booking, planned verdict,
coverage credit, or charter identity. The parent-owned charter id is ${charter.charter_id ?? 'pending'}.

## Authority

- Parent requirements: ${charter.parent_requirement_ids.join(', ')}
- Run id: ${charter.run_id}
- Generation: ${charter.generation}
- Source fingerprint: ${charter.source_fingerprint}
- Parent proposal digest: ${charter.proposal_digest}
- Base plan digest: ${charter.base_plan_digest}
- Base manifest digest: ${charter.base_manifest_digest}
- Risk: ${charter.risk.description}
- Risk source: ${charter.risk.source_ref} (${charter.risk.source_sha256})
- Exact prerequisites: ${charter.prerequisite_ids.join(', ')}
- Fixture lease: ${leaseLine(charter.fixture_lease)}
- Authoritative scope: ${JSON.stringify(charter.scope)}
- Reset epoch: ${charter.reset_epoch}

## Falsifiable experiment

- Hypothesis: ${charter.hypothesis.statement}
- Falsifier: ${charter.hypothesis.falsifier}
- Independent oracle: ${charter.oracle.description}
- Oracle source: ${charter.oracle.source_ref}

Competing explanations:
${alternativeRows(charter)}`

const charterExecution = (charter, context) => `## Clean starting state

Starting state: ${charter.reset_recipe.starting_state}

${bullets(charter.reset_recipe.steps)}

## Permitted discriminating actions

${actionRows(charter)}

Budget: ${charter.budget.max_seconds}s and ${charter.budget.max_actions} actions.
Stop after ${charter.stop_conditions.max_no_information} no-information observations,
${charter.stop_conditions.max_followups} followups, or depth ${charter.stop_conditions.max_depth}.

Expected evidence:
${bullets(charter.expected_evidence)}

${executorProtocol(charter, context)}

## Decision protocol

Record the observation, reconsider every competing explanation, and propose only the cheapest
permitted action that distinguishes at least two live alternatives.
Never treat a four-row result as proof of a ten-row limit. Record that outcome as \`weak_oracle_held\` and seek evidence that
exercises the limit. An unknown oracle is \`oracle_uncertain\`. Two no-information observations stop
the branch. A known absence may support a surrounding-behavior experiment only with a healthy,
evidenced positive control; it cannot waive the oracle, reset, evidence, prerequisite, lease,
budget, or stop contracts.`

export function buildCharterPrompt(charter, context) {
  return `${charterHeader(charter)}\n\n${charterExecution(charter, context)}`
}
