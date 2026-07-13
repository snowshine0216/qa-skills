// Flag-on (FQPO_EXHAUSTIVE_DRAFT=1) phase-4a shard description builder (item 003, E-lane).
// A SEPARATE builder — legacy phase4a.mjs stays byte-untouched. Renders the ADR-0018 grammar
// from the shared constant (RD-Q4). Each shard authors a subcategory→scenario→step FRAGMENT
// for ONE coverage-ledger section, one candidate per spine value per repeated axis, value-only
// (no value×surface cross-product), each candidate carrying its Applies-to + one Iterates line.
// The priority-budget directive and the "state ONCE" / roll-up / bare-sampling mandates are
// REMOVED (they move to 4c's output contract).
import { ITERATES_GRAMMAR_LINE, APPLIES_TO_GRAMMAR_LINE } from './iteratesGrammar.mjs'

export function buildPhase4aShardDescription({ featureId, runDir, shard, outputFragmentPath }) {
  return `You are drafting ONE SHARD of an exhaustive QA plan for ${featureId}. Your shard covers exactly the coverage-ledger section **${shard.heading}**. Read this run's evidence before drafting:
- ${runDir}/context/coverage_ledger_${featureId}.md — the floor for coverage; your shard drafts the "${shard.heading}" section's rows exhaustively.
- ${runDir}/coverage_spine.json — \`platform_matrix\` (surface coordinates) and \`dimensions[]\` (per-axis content dimensions, each \`{id, values[]}\`).
- ${runDir}/context/confluence_design_${featureId}.md, design_contracts_${featureId}.md, jira_issue_${featureId}.md (if present).

Your ledger section:

${shard.sectionContent}

## Exhaustive value-only drafting (mandatory)

For EVERY ledger row in your section, author ONE candidate scenario per spine dimension value, per repeated axis id — value-only, with NO value×surface cross-product. Each candidate MUST carry:
- a FIRST leaf \`Applies to:\` line selecting coordinate/mode pairs VERBATIM from \`coverage_spine.json\` \`platform_matrix\`. Grammar:

    ${APPLIES_TO_GRAMMAR_LINE}

- a sibling \`Iterates:\` line (placed after the Applies-to line) naming EXACTLY ONE per-axis dimension id and ONE value, VERBATIM from \`coverage_spine.json\` \`dimensions[]\`. Grammar:

    ${ITERATES_GRAMMAR_LINE}

Author one candidate per value: if a dimension declares values [currency, date, integer], emit three candidates, each naming one value on its Iterates line. Each candidate MUST have a DISTINCT scenario title that names its value (e.g. "sort ascending — currency" vs "sort ascending — date") — the downstream phase-4c compress locates blocks by exact title, so identical titles halt the run. Do not collapse values into one scenario; the compress phase (4c) does the collapsing, audited.

## Fragment output (mandatory)

Write ONLY your fragment to ${outputFragmentPath}. Your fragment is a subcategory→scenario→step tree:
- do NOT author the H1 title, the \`| Field | Value |\` metadata table, or the post-compress synthesis table — the orchestrator assembles those (the synthesis table is authored post-compress in 4b).
- when your scenarios need pre-created fixtures, declare them under a \`## Pre-Requisites\` section with \`### \`-named fixture tables; when scenarios share a sign-in/open preamble, factor it into a \`## Common Setup\` section with \`### CS-N\` blocks. The orchestrator union-merges these across shards, so declare only what YOUR shard needs.
- every scenario bullet is prefixed with a priority tag \`* <P0>\`..\`* <P3>\` and uses plain user-observable leaf language (no camelCase/all-caps implementation tokens at leaf depth ≥ 8 spaces).
- use the Unicode arrow "→" (U+2192), never the ASCII "->" digraph.

If ${runDir}/context/validator_feedback_phase4a_${featureId}.md exists, read it and address every listed failure first.`
}
