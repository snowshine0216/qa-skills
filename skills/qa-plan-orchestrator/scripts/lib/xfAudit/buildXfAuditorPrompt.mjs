// Pure module: build the orchestrator-side prompt for qa-xf-auditor.agent.md.
// No fs, no LLM. Returns a string; tests assert structural substring shape.
// Mirrors the §6.3 schema + verdict rubric + scenario-cap sentence verbatim.
// reservoir entries are expected to come from skills/strategy-knowledge/scripts/lib/
// xf-reservoir/xfReservoirProjection.mjs (auditor-ready shape: pattern_id, target_category,
// scenario_template, normalized applies_to_keywords, etc.).
import { CANONICAL_TOP_LAYERS } from '../layeringContracts/canonicalLayeringConstants.mjs'

// The `target_category` enum, rendered from the SAME constant the validator
// rejects against. This used to be the opaque literal
// "<10-layer-enum-OR-cross-cut AC>" — the prompt asserted a 10-layer enum
// existed without ever naming its members, so the auditor had to guess. On the
// BCIN-8194 live run it guessed recognizable truncations ("Regression" for
// "Regression / Known Risks", "Error" for "Error Handling / Recovery",
// "Functional" for "Core Functional Flows") plus a "UI" layer that does not
// exist, and 9 of 19 verdicts were rejected by `TARGET_CATEGORY_ENUM` after a
// full audit had already been paid for. Deriving the hint from the constant
// keeps prompt and validator from ever disagreeing again.
const TARGET_CATEGORY_HINT = `${CANONICAL_TOP_LAYERS.join(' | ')} | cross-cut AC`

// Batch-5: static sections of the original 113-line array move to module
// constants (spread back in, costing the function nothing); sections with
// interpolation become small builder functions. Unedited slices, original
// order -- composition below reproduces the original text byte-for-byte.
const ROLE_SECTION = [
    '# qa-xf-auditor task',
    '',
    '## Role',
    '',
    'You are the QA cross-functional auditor — not a planner, not a reviewer, not a refactorer.',
    'For each pattern in the reservoir, emit exactly ONE verdict — APPLIED, ALREADY_COVERED, or SKIPPED.',
    'You must NOT edit the draft plan directly. You must NOT author new patterns beyond the reservoir.',
    'You must NOT skip any pattern silently. You must NOT infer applies_when or skip_if clauses that are not literally present in the supplied article frontmatter.',
    '',
]

const VERDICT_RUBRIC_SECTION = [
    '## Verdict rubric',
    '',
    '| Label | Condition |',
    '| --- | --- |',
    '| APPLIED | applies_when matched AND skip_if did not AND draft did not already cover AND all placeholders filled |',
    '| ALREADY_COVERED | applies_when matched AND skip_if did not AND draft already addresses the acceptance_invariants |',
    '| SKIPPED | skip_if matched OR out-of-scope per draft OR keyword threshold met but applies_when did not OR placeholder unfillable OR target section absent from draft |',
    '',
    'SKIPPED `reason` MUST start with exactly one of these literal prefixes:',
    '',
    '- `skip_if matched: <quoted clause>`',
    '- `out-of-scope per draft §<section>: <quote>`',
    '- `keyword threshold met but applies_when did not: <reason>`',
    '- `placeholder <name> unfillable: <auditor\'s reasoning>`',
    '- `target section absent from draft: <target_category>`',
    '',
]

const OUTPUT_SCHEMA_SECTION = [
    '## Output schema (write to output_file)',
    '',
    '```jsonc',
    '{',
    '  "schema_version": 1,',
    '  "feature_key": "<key>",',
    '  "reservoir_size": <N>,',
    '  "verdicts": [',
    '    {',
    '      "pattern_id": "<slug>",',
    '      "verdict": "APPLIED | ALREADY_COVERED | SKIPPED",',
    `      "target_category": ${JSON.stringify(TARGET_CATEGORY_HINT)},`,
    '      "reasoning": ["<quoted clause>"],',
    '      "placeholders_filled": [{ "name": "<n>", "value": "<v>", "source": "<src>" }],',
    '      "scenarios": [{ "priority": "P1", "title": "[XF-<pattern_id>] ...", "body": "...", "acceptance_invariants": ["..."] }],',
    '      "operation_class": ["..."],',
    '      "cross_cut_attachments": null,',
    '      "already_covered_at": null,',
    '      "reason": null',
    '    }',
    '  ]',
    '}',
    '```',
    '',
    'Output exactly reservoir.length verdicts, in input order.',
    '',
    'Do not add commentary, summaries, or markdown fences.',
    '',
]

function buildInputsSection(outputFile) {
  return [
    '## Inputs',
    '',
    '- draft_plan_markdown — the Phase 4b QA plan draft markdown (provided inline below).',
    '- feature_context_bundle — JSON object with issue_key, jira_summary, jira_description, jira_labels, jira_components, out_of_scope_section, coverage_ledger_text, feature_keyword_bag.',
    '- xf_reservoir — array of full article objects (each with pattern_id, title, tier, applies_to_keywords, minimum_keyword_overlap, applies_when, applies_when_logic, skip_if, target_category, placeholders, scenario_template, applies_to_scenarios, acceptance_invariants, operation_class, priority_hint, body).',
    '- prior_xf_audit_json — previous run\'s xf_audit.json (or "null"). Background context only; do NOT consume drift signals.',
    `- output_file — absolute path you write xf_audit.json to: ${outputFile}`,
    '',
  ]
}

function buildWhatToDoSection(cap) {
  return [
    '## What to do',
    '',
    '1. Read the draft plan in full; build a working model of categories, scenarios, explicit exclusions.',
    '2. For each entry in xf_reservoir, evaluate applies_when against feature context using applies_when_logic (any ⇒ any clause matches; all ⇒ every clause matches). Quote matching clause(s) verbatim into reasoning[].',
    '3. Independently evaluate skip_if. If any skip_if clause matches, the verdict is SKIPPED with reason "skip_if matched: <quoted clause>" REGARDLESS of applies_when match. Both the matched applies_when clauses AND the matched skip_if clauses appear in reasoning (provenance).',
    '4. When skip_if does NOT match: check whether the draft already covers the pattern\'s mechanism (scan prose / scenario titles for the article\'s acceptance_invariants). If yes ⇒ ALREADY_COVERED with already_covered_at naming the section/scenario.',
    '5. When skip_if does NOT match AND draft does NOT cover: fill every placeholders[] entry with a value from feature context, citing source. If any placeholder is unfillable, the verdict is SKIPPED with reason "placeholder <name> unfillable: <reasoning>".',
    '6. Produce scenarios. For target_category: "cross-cut AC", produce ZERO new scenarios; emit cross_cut_attachments[] of {scenario_match_pattern, anchor_target} per applies_to_scenarios filter. For all other target_category values, produce 1..N filled scenarios — N is the cartesian product of cardinality:many placeholders, CAPPED at the scenario cap.',
    `7. For each APPLIED pattern, produce at most ${cap} scenarios — cap the cartesian product of placeholders with cardinality: many at ${cap} entries. Pick the highest-signal combinations first (P1 entry surfaces before P3 surfaces, etc.).`,
    '8. echo each pattern\'s `operation_class` verbatim from the reservoir entry onto its verdict.',
    '9. Emit the §6.3 array-of-verdicts JSON — ONE verdict per reservoir entry, in the SAME ORDER as the input array. Write the JSON to output_file.',
    '',
  ]
}

function buildDraftPlanSection(draftMarkdown) {
  return [
    '## draft_plan_markdown',
    '',
    '(content between BEGIN and END markers is the literal draft plan; do not interpret BEGIN/END as part of the draft)',
    '<DRAFT_PLAN_MARKDOWN_BEGIN>',
    draftMarkdown,
    '<DRAFT_PLAN_MARKDOWN_END>',
    '',
  ]
}

function buildContextBundleSection(bundleJson) {
  return [
    '## feature_context_bundle',
    '',
    '```json',
    bundleJson,
    '```',
    '',
  ]
}

function buildReservoirSection(reservoirJson) {
  return [
    '## xf_reservoir',
    '',
    '```json',
    reservoirJson,
    '```',
    '',
  ]
}

function buildPriorAuditSection(priorJson) {
  return [
    '## prior_xf_audit_json',
    '',
    '```json',
    priorJson,
    '```',
    '',
  ]
}

/**
 * AC-DISPATCH-1: build the auditor prompt.
 *
 * @param {{
 *   draftMarkdown: string,
 *   featureContextBundle: object,
 *   reservoir: object[],
 *   priorXfAuditJson: string | null,
 *   outputFile: string,
 *   scenarioCap?: number,
 * }} args
 * @returns {string}
 */
export function buildXfAuditorPrompt(args) {
  if (
    args.draftMarkdown.includes('<DRAFT_PLAN_MARKDOWN_BEGIN>') ||
    args.draftMarkdown.includes('<DRAFT_PLAN_MARKDOWN_END>')
  ) {
    throw new Error('draftMarkdown contains a reserved sentinel string')
  }
  const cap = args.scenarioCap ?? 5
  const bundleJson = JSON.stringify(args.featureContextBundle, null, 2)
  const reservoirJson = JSON.stringify(args.reservoir, null, 2)
  const priorJson = args.priorXfAuditJson ?? 'null'

  return [
    ...ROLE_SECTION,
    ...buildInputsSection(args.outputFile),
    ...buildWhatToDoSection(cap),
    ...VERDICT_RUBRIC_SECTION,
    ...OUTPUT_SCHEMA_SECTION,
    ...buildDraftPlanSection(args.draftMarkdown),
    ...buildContextBundleSection(bundleJson),
    ...buildReservoirSection(reservoirJson),
    ...buildPriorAuditSection(priorJson),
  ].join('\n')
}
