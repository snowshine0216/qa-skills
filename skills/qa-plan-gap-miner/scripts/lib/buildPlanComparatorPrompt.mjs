// Pure: build the LLM-bound prompt string for plan-vs-plan comparison.
// Mirrors buildGapMinerPrompt.mjs in shape. User-data segments (plans) pass through
// unchanged; the forbidden-token guard runs on the template only.

const SCHEMA = `{
  "plan_a_label": "<labelA>",
  "plan_b_label": "<labelB>",
  "missing_scenarios": [
    {
      "scenario_id": "<lowercase_snake_case_unique_id>",
      "title": "<short scenario title>",
      "section_in_reference": "<heading path in plan B, e.g. 'Selector Copy > Context Menu Display'>",
      "verdict": "missing" | "partially_covered",
      "if_partially_covered": null | { "existing_coverage_in_plan_a": "<quote or section path>", "what_is_missing": "<the delta plan A does not exercise>" },
      "description": "<one-paragraph description of what the scenario tests and why it matters>",
      "recommended_test_steps": ["<step 1>", "<step 2>"],
      "feature_specificity": "feature_specific" | "potentially_generalizable",
      "rationale_for_generalizability": "<only when potentially_generalizable; explain the mechanism that could apply to other features>"
    }
  ],
  "already_covered": [
    {
      "scenario_in_reference": "<heading path in plan B>",
      "plan_a_section": "<heading path in plan A>",
      "evidence_snippet": "<short quote from plan A demonstrating coverage>"
    }
  ],
  "skipped_in_reference": [
    {
      "scenario_in_reference": "<heading path in plan B>",
      "reason_to_skip": "<why plan A reasonably excludes this — out of scope, different surface, etc.>"
    }
  ]
}`

export function buildPlanComparatorPrompt(ctx) {
  return [
    `# Task: emit plan_comparison.json comparing two QA plans`,
    ``,
    `Plan A is the QA plan currently under test. Plan B is a "more coverage" reference plan.`,
    `Your job: find scenarios in plan B that plan A does NOT cover (or covers only partially), so the planner can patch plan A.`,
    `Compare on MECHANISM (what is being verified), not surface wording. Two differently-worded scenarios that exercise the same mechanism count as already_covered.`,
    ``,
    `## Plan A label: ${ctx.labelA}`,
    `## Plan B label: ${ctx.labelB}`,
    ``,
    `## Plan A (under test, read-only)`,
    ctx.planAMarkdown,
    ``,
    `## Plan B (reference, read-only)`,
    ctx.planBMarkdown,
    ``,
    `## Required output schema`,
    SCHEMA,
    ``,
    `## Output rules`,
    `- Write plan_comparison.json to ${ctx.outputFile} — JSON only, no commentary, no markdown fences, no chain-of-thought outside the JSON body.`,
    `- EVERY scenario from plan B must appear in exactly one of missing_scenarios, already_covered, or skipped_in_reference. Silent cherry-picking is forbidden.`,
    `- 'missing' means plan A does not exercise the mechanism at all.`,
    `- 'partially_covered' means plan A covers some configurations but misses a specific variant, layer, or layout dimension plan B exercises.`,
    `- 'skipped_in_reference' is for plan B scenarios that plan A reasonably excludes (out of scope, different feature surface, different release). Include a concrete reason.`,
    `- feature_specificity: default to 'feature_specific'. Mark 'potentially_generalizable' only if the underlying mechanism (e.g. context-menu mode-gating, single-vs-group menu eligibility, cross-layout target remapping) could plausibly apply to features beyond ${ctx.labelA}.`,
    `- recommended_test_steps must be answerable from plan-context alone — do NOT cite world knowledge or invent fixtures that are not in plan A.`,
  ].join('\n')
}
