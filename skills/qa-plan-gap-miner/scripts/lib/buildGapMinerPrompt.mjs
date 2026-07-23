// Pure: build the LLM-bound prompt string. Embeds §5.4 schema + verdict table verbatim.
// AC-P1-2. Template carries no forbidden token. User-data segments (plan/defects/ledger)
// pass through unchanged (the guard is on the template, not on the assembled prompt).

const SCHEMA = `{
  "feature_key": "<KEY>",
  "gaps_found": [
    {
      "verdict": "new | reinforce_additive | reinforce_mutating",
      "pattern_id": "xf_<slug>",
      "if_reinforce_additive": null | { "existing_article_path": "...", "source_evidence_block": {...} },
      "if_reinforce_mutating":  null | { "superseded_article_path": "...", "full_frontmatter_and_body": {...} },
      "if_new":                 null | { "frontmatter": {...}, "body": "..." },
      "defect_keys": ["<DEFECT-KEY>"],
      "plan_section_extended": "<canonical layer name>",
      "generalizability_argument": "applies to any feature where ...",
      "falsified_equivalence": null | { "claim": "<the equivalence claim the defect disproves>", "dimension": "<value dimension>", "counterexample": { "value": "...", "expected": "...", "observed": "..." }, "applies_when": "..." }
    }
  ],
  "non_gaps": [
    { "defect_key": "<DEFECT-KEY>", "reason": "plan covered X at line Y" }
  ]
}`

const VERDICT_TABLE = `| Verdict | When | Effect |
|---|---|---|
| new                  | no existing article matches the gap mechanism                              | emit a new article in status: draft |
| reinforce_additive   | existing article matches; only new source_evidence to add (no semantic change) | append evidence, bump version, leave status unchanged |
| reinforce_mutating   | existing article matches but needs a semantic change to one of the mutating fields (applies_when, skip_if, scenario_template, placeholders, acceptance_invariants, target_category, or tier) | emit a new article with supersedes:[<old_id>] in status: draft; old article stays published until promoted |`

export function buildGapMinerPrompt(ctx) {
  return [
    `# Task: emit gap_findings.json for ${ctx.issueKey}`,
    ``,
    `## Existing patterns (dedup awareness)`,
    JSON.stringify(ctx.existingPatterns, null, 2),
    ``,
    `## QA plan (read-only)`,
    ctx.planMarkdown,
    ``,
    `## Defect report (read-only)`,
    ctx.defectsMarkdown,
    ``,
    ...(ctx.ledgerMarkdown ? [`## Coverage ledger`, ctx.ledgerMarkdown, ``] : []),
    `## Required output schema (§5.4)`,
    SCHEMA,
    ``,
    `## Verdict classification table (§5.4)`,
    VERDICT_TABLE,
    ``,
    `## Output rules`,
    `- Write gap_findings.json to ${ctx.outputFile} — JSON only, no commentary, no markdown fences, no chain-of-thought outside the JSON body.`,
    `- non_gaps MUST list every defect the plan already covers. Silent cherry-picking is forbidden.`,
    `- Prefer reinforce_additive over new when an existing pattern_id matches the mechanism.`,
    `- Refuse to chain through articles with status: deprecated — raise as a comment-style entry instead.`,
    `- applies_when / skip_if clauses MUST be answerable from feature context alone (no world knowledge).`,
  ].join('\n')
}
