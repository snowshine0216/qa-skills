// skills/qa-browser-test/scripts/lib/scenario-execution/scenarioOutputContract.mjs
// PURE prompt text: the scenario executor's RESULT CONTRACT — the result.json shape it
// must write, and the `verification[]` vocabulary that shape depends on.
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

/** Pure: the prose defining `verification[]` and its method vocabulary. */
export const verificationContractProse = () => `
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

/** Pure: the `verification[]` entry example spliced into the result-shape JSON. */
export const verificationShapeExample = () => `  "verification": [
    {
      "step": "Email Notification defaults ON for a Snapshot subscription",
      "method": "dom_probe",
      "expected": "button[role=switch] aria-checked='true'",
      "observed": "aria-checked='true', class 'ant-switch ant-switch-checked'",
      "status": "pass",
      "evidence": "DELIVERY panel of the Edit Subscription dialog",
      "screenshots": ["006-reopened-notification-still-on.png"]
    }
  ],`

export function scenarioOutputBlock({ scenarioId, outputDir, errorCodes, screenshotDirNote }) {
  return `## Output

Write your results as:
1. A status for each step: PASS, FAIL, or BLOCKED.
2. An overall scenario status: PASS (all steps pass), FAIL (any non-blocking step failed), BLOCKED (a blocking step failed).
3. Screenshots saved to the screenshots directory${screenshotDirNote}.
${outputDir ? `\nIMPORTANT: First run \`mkdir -p ${outputDir}\` via Bash to ensure the output directory exists. Write all output files to \`${outputDir}/\` using absolute paths.\n` : ''}
Output a JSON summary:

Allowed values for \`errors[].code\` — choose EXACTLY ONE per error:
${errorCodes.map(c => `  - \`${c}\``).join('\n')}

Put the specific human detail (widget name, operation name, exact symptom) in the \`detail\` field, NOT in \`code\`.
${verificationContractProse()}
For every FAIL or BLOCKED result, \`failure_kind\` is REQUIRED so the scheduler can
propagate the failure correctly. Use \`auth\`, \`environment\`, or \`build_health\` for run-wide
infrastructure blocks; \`fixture\` or \`reset\` for scoped setup failures; and
\`product_assertion\` for a product behavior that blocks the campaign. PASS uses \`null\`.

\`\`\`json
{
  "scenario_id": "${scenarioId}",
  "status": "pass|fail|blocked",
  "failure_kind": "product_assertion|fixture|reset|auth|environment|build_health|null",
  "steps_total": <number>,
  "steps_pass": <number>,
  "knowledge_required": "what you needed to know",
  "observations": ["observation 1"],
${verificationShapeExample()}
  "errors": [
    {
      "component": "step-3",
      "code": "OPERATION_ABSENT",
      "detail": "Move To menu absent on grouped visualization",
      "message": "The Move To option was not present in the right-click context menu when a grouped viz was selected.",
      "screenshot": "scenarios/${scenarioId}/screenshots/047-step3-fail.png",
      "captured_at": "<ISO-8601>"
    }
  ]
}
\`\`\``
}
