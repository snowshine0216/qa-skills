// skills/qa-browser-test/scripts/lib/scenario-execution/scenarioOutputContract.mjs
// PURE prompt text: the scenario executor's RESULT CONTRACT — the result.json shape it
// must write, the `verification[]` vocabulary that shape depends on, and the ONE path
// shape every cited screenshot uses.
//
// Split from unitPromptBlocks.mjs, which was at its module-size ratchet and is a
// collection of prompt blocks rather than a home for one block's full contract. The shape
// and the vocabulary it references live together so they cannot drift apart.
//
// WHY THE CONTRACT EXISTS. The executor is the only party that KNOWS whether a check
// was automated or eyeballed, and nothing ever asked it to say. The report could
// therefore describe what a scenario concluded and never how — and inferring
// "automated" from the wording of a check would be a claim about how the work was
// done, invented. `method` closes that with a recorded fact.
//
// WHY ONE CITATION SHAPE. This file used to state TWO, forty lines apart:
// `errors[].screenshot` by a run-relative example, `verification[].screenshots` by a
// bare-filename one — and it said nothing at all about `check_results[].screenshots`.
// An example is what an executor copies, so that was not an inconsistency in the prose,
// it WAS the instruction. Measured on BCIN-8194's 20260728T100433Z-e4466533: 13
// citations, 10 distinct paths, and 5 of them bare filenames that resolve to nothing
// when read as run-relative. All 5 came from `check_results[]` — the one field with no
// example to copy, so the executor invented a shape.
//
// AND IT FAILS QUIETLY, which is why it has to be fixed here rather than absorbed by a
// consumer. Resolving a bare name against a scenario's screenshot directory is exactly
// the guess stageDeclaredIo.mjs's header forbids, and an observed-io row is
// `declared: false`, so it can never raise a violation — a wrong resolution lands as
// `present: false` and reads as evidence LOSS that never happened. There is no
// consumer-side repair that does not invent a fact.
//
// WHY `defect_candidates[]` IS GATED. It is rendered only for a prompt that also carries
// the C3 read loop (renderC3ReadLoopBlock), because a field with no producer is an
// invitation to invent entries: a C3-off executor has no console/network channel to read
// and would be left guessing what belongs there. The two are switched by the SAME
// `c3Enabled` flag, threaded from buildScenarioPrompt through outputAndScreenshotBlocks,
// so the loop and its landing zone appear together or not at all. Its shape and prose live
// in ../defect-detection/defectCandidateContract.mjs, beside the ErrorSignal definition the
// detection logic consumes — one definition, not two agreeing guesses.
//
// THE PREFIX IS SUPPLIED, NOT DERIVED. The orchestrator already knows the run-relative
// screenshots directory (unitContainer's `unitRelativePaths`), so it hands over the
// literal string. That removes the only step at which the executor could guess — the
// same rule stageDeclaredIo.mjs applies to declarations, applied to a prompt.

import { defectCandidateContractProse, defectCandidateShapeExample } from '../defect-detection/defectCandidateContract.mjs'
import { behavioralCandidateContractProse, behavioralCandidateShapeExample } from '../exploration/behavioralCandidate.mjs'

/** Pure: the prose defining `verification[]` and its method vocabulary. */
export const verificationContractProse = () => `
Execution issues must already be captured with stored:true before writing this result. On a failed
capture, pause this executor and preserve its observation payload; retry capture before continuing.
A recovered issue remains in its separate execution record while this result retains its actual verdict.

\`verification[]\` is HOW you checked each thing — one entry per check, and it is what the
final report's Verification Detail section is built from. \`method\` must be one of:
  - \`dom_probe\` — you read the DOM or a computed style and asserted on it
  - \`network_payload\` — you inspected a request or response body
  - \`screenshot\` — a rendered screenshot is the evidence
  - \`mailpit\` — you confirmed a delivery in the mail catcher
  - \`cli\` — a command's output is the evidence
  - \`operator_manual\` — you judged it by looking, with no probe behind it
Record the method you ACTUALLY used; never guess one, and never label an eyeball check
as a probe. \`operator_manual\` is a perfectly good answer and a wrong \`dom_probe\` is not —
the report prints this as fact, so an invented method is worse than an honest one.
\`expected\` and \`observed\` are both required: a bare verdict cannot be re-checked by a reader.`

/**
 * Pure: the ONE rule for citing a screenshot, naming every field that cites one.
 *
 * Stated in prose AND obeyed by every example below, because the two disagreeing is
 * what produced the mixed paths this rule exists to remove. Empty when no prefix was
 * supplied — a rule quoting `undefined/` would be worse than no rule.
 */
export const citedScreenshotProse = (prefix) => (prefix ? `
EVERY screenshot you cite is written as a RUN-RELATIVE path beginning \`${prefix}/\` —
in \`errors[].screenshot\`, in \`verification[].screenshots\`, and in
\`check_results[].screenshots\` alike. Never a bare filename: the same filename occurs
under more than one unit, so a bare name cannot be resolved back to a file, and a reader
who cannot open your evidence cannot check it. Use exactly the prefix above; do not
rewrite it, shorten it to the filename, or make it absolute.` : '')

/**
 * Pure: one example citation. `<prefix>/<name>` when a prefix is known, the bare name
 * when it is not.
 *
 * No prefix means the caller told this block nothing about the layout, and inventing a
 * leading `/` or interpolating `undefined` would put a path in a prompt that no branch
 * will ever write. Every production call site supplies one — the prefix needs only the
 * unit id, not the run dir — so the bare branch is reachable only by a direct call that
 * declined to say where screenshots live, and then a bare name is the honest answer.
 */
const cite = (prefix, name) => (prefix ? `${prefix}/${name}` : name)

/** Pure: the `verification[]` entry example spliced into the result-shape JSON. */
export const verificationShapeExample = (prefix) => `  "verification": [{"step":"Email defaults ON","method":"dom_probe","expected":"aria-checked=true","observed":"aria-checked=true","status":"pass","evidence":"DELIVERY panel","screenshots":["${cite(prefix, '001-verification.png')}"]}],`

/**
 * Pure: the `check_results[]` example.
 *
 * It exists BECAUSE its absence is what produced the bare filenames: every one of
 * BCIN-8194's five unresolvable citations came from this field, which the contract
 * described nowhere while showing examples for the two beside it.
 */
export const checkResultsShapeExample = (prefix) => `  "check_results": [{"check_id":"check_d72c3edb","status":"pass","evidence":"observed behavior","screenshots":["${cite(prefix, '002-check.png')}"]}],`

/** Pure: executor clocks and runtime are required on every result.json. */
export const executorClockContractProse = () => `
\`started_at\`, \`completed_at\`, and \`agent_runtime\` are REQUIRED on every result.
\`started_at\` and \`completed_at\` are ISO-8601 instants of the work you actually did — not the orchestrator dispatch/commit envelope.
\`agent_runtime\` is the runtime that executed this unit (named agent or \`general-purpose\`).`

/** Pure: saved-instance identity the producer digest reads from result.json. */
export const executorInstanceStateContractProse = () => `
\`instance_state\` is REQUIRED when you saved: \`{ savedOid, savedName, saveKind, lastUpdated?, viewFilterChips }\`.
\`savedOid\` is the concrete object id from instances/save or saveAs — not the logical fixture name.
\`savedName\` is the exact title after save (typed in Save As or shown in the editor title).
\`saveKind\` is one of \`save|save_as|overwrite\` describing which commit produced \`savedOid\`.
\`viewFilterChips\` is the chip list on that instance. Do not put chips only on \`observations\`; observations stay a string array.`

/**
 * Pure: the fenced result.json SHAPE, every screenshot in it already prefixed.
 *
 * Extracted from scenarioOutputBlock, which the function-size ratchet caught at 53 lines
 * against its 50 limit once `check_results[]` gained the example it had always been
 * missing. The seam is the one the module header already draws: this is the SHAPE the
 * executor writes, while its caller is the INSTRUCTIONS about that shape. They share only
 * `scenarioId` and the prefix, which is why splitting them costs nothing.
 */
export const resultShapeJson = (scenarioId, prefix, defectCandidates = false, behavioralCandidates = false) => `\`\`\`json
{
  "scenario_id": "${scenarioId}",
  "status": "pass|fail|blocked",
  "failure_kind": "product_assertion|fixture|reset|auth|environment|build_health|null",
  "started_at": "<ISO-8601>", "completed_at": "<ISO-8601>", "agent_runtime": "<named-agent|general-purpose>",
  "steps_total": <number>, "steps_pass": <number>,
  "knowledge_required": "what you needed to know", "observations": ["observation"], "instance_state": {"savedOid":"<oid>","savedName":"<title>","saveKind":"save|save_as|overwrite","lastUpdated":"<ISO-8601>?","viewFilterChips":["<chip>"]},
${defectCandidates ? `${defectCandidateShapeExample().replace(/\n\s*/g, ' ')}\n` : ''}${behavioralCandidates ? `${behavioralCandidateShapeExample({ scenarioId, evidencePrefix: prefix }).replace(/\n\s*/g, ' ')}\n` : ''}${verificationShapeExample(prefix)}
${checkResultsShapeExample(prefix)}
  "errors": [{"component":"step-3","code":"OPERATION_ABSENT","detail":"exact symptom","message":"what failed","screenshot":"${cite(prefix, '003-error.png')}","captured_at":"<ISO-8601>"}]
}
\`\`\``

const standaloneBehavioralExample = (input) => behavioralCandidateShapeExample(input)
  .replace('"generation":<positive integer>', '"generation":1')
  .replace(/,\s*$/, '')

export const behavioralCandidateOutputBlock = ({ scenarioId, evidencePrefix }) => `## Behavioral Candidate Output (C1/C2 only)

${behavioralCandidateContractProse()}

When a selected C1/C2 check finds a mismatch, add this optional field to the result JSON:

\`\`\`json
{
${standaloneBehavioralExample({ scenarioId, evidencePrefix })}
}
\`\`\``

export function scenarioOutputBlock({ scenarioId, outputDir, errorCodes, screenshotPathPrefix = '', defectCandidates = false, behavioralCandidates = false }) {
  const prefix = screenshotPathPrefix || ''
  return `## Output

Write your results as:
1. A status for each step: PASS, FAIL, or BLOCKED.
2. An overall scenario status: PASS (all steps pass), FAIL (any non-blocking step failed), BLOCKED (a blocking step failed).
3. Screenshot citations use the canonical run-relative prefix \`${prefix}/\`; the Screenshot Location block owns the write path.
${outputDir ? `\nIMPORTANT: First run \`mkdir -p ${outputDir}\` via Bash to ensure the output directory exists. Write all output files to \`${outputDir}/\` using absolute paths.\n` : ''}
Output a JSON summary:

Allowed values for \`errors[].code\` — choose EXACTLY ONE per error:
${errorCodes.map(c => `  - \`${c}\``).join('\n')}

Put the specific human detail (widget name, operation name, exact symptom) in the \`detail\` field, NOT in \`code\`.
${verificationContractProse()}
${defectCandidates ? `\n${defectCandidateContractProse()}\n` : ''}${behavioralCandidates ? `\n${behavioralCandidateContractProse()}\n` : ''}${citedScreenshotProse(prefix)}${executorClockContractProse()}${executorInstanceStateContractProse()}
For every FAIL or BLOCKED result, \`failure_kind\` is REQUIRED so the scheduler can
propagate the failure correctly. Use \`auth\`, \`environment\`, or \`build_health\` for run-wide
infrastructure blocks; \`fixture\` or \`reset\` for scoped setup failures; and
\`product_assertion\` for a product behavior that blocks the campaign. PASS uses \`null\`.

${resultShapeJson(scenarioId, prefix, defectCandidates, behavioralCandidates)}`
}
