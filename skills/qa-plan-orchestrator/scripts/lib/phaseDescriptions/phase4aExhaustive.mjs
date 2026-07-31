// Flag-on (FQPO_EXHAUSTIVE_DRAFT=1) phase-4a shard description builder (item 003, E-lane;
// mandate semantics RESCOPED item 005 — see the "Exhaustive value-only drafting" section below).
// A SEPARATE builder — legacy phase4a.mjs stays byte-untouched. Renders the ADR-0018 grammar
// from the shared constant (RD-Q4). Each shard authors a subcategory→scenario→step FRAGMENT
// for a ROW-RANGE of the ledger's scenario-bearing floor, one candidate per spine value per
// repeated axis, value-only (no value×surface cross-product), each candidate carrying its
// Applies-to + one Iterates line. The priority-budget directive and the "state ONCE" /
// roll-up / bare-sampling mandates are REMOVED (they move to 4c's output contract).
import { ITERATES_GRAMMAR_LINE, APPLIES_TO_GRAMMAR_LINE } from './iteratesGrammar.mjs'

// Item 005 live defect (HALT_PHASE4A_SHARD_COLLISION, BCIN-8337 acceptance run): every shard
// was told to name its Common Setup blocks `### CS-N`, a LOCAL numbering with no visibility
// into sibling shards. Five parallel shards each independently declared "### CS-1" (and CS-2,
// CS-3...) with DIFFERENT setup steps, so the assembler's dedup-or-halt (mergeNamedBlocks in
// phase4aShards.mjs) correctly saw the same id + different content and halted. Common Setup
// ids need the SAME cross-shard-uniqueness the assembler already gives fixture names (which
// are content-derived, not locally numbered) — so the shard prompt must hand each shard a
// prefix that is unique BEFORE the agent starts numbering. Pure: derives a short, deterministic
// token from the shard's slug — `scenario-units-part-2-of-5` -> `su-p2` (the common case, since
// planPhase4aShards row-ranges a section into "part N of M" shards); any other slug shape
// (e.g. a whole-section shard with no row-range) falls back to the slug itself, which is
// already unique per planPhase4aShards' dedupeSlugs.
//
// Ship-review finding (adversarial pass): planPhase4aShards can shard TWO different sections in
// the same run (the primary section, plus the conditional one when it has an orphan row — see
// phase4aShards.mjs's resolveDraftingAllowlist). The original `p${N}` token kept only the numeric
// part, discarding which SECTION it came from, so "scenario-units-part-1-of-M" and
// "acceptance-criteria-traceability-part-1-of-N" both produced the bare token "p1" — the exact
// collision this function exists to prevent, just reintroduced at the section boundary. The
// prefix now carries a short acronym of the section slug ahead of the part number (e.g. `su-p2`,
// `act-p1`) so two different sections can never collide on the same part number.
export function shardCommonSetupPrefix(slug) {
  const s = String(slug || '')
  const m = s.match(/^(.+)-part-(\d+)-of-\d+$/)
  if (!m) return s || 'shard'
  const [, sectionSlug, partNum] = m
  const tag = sectionSlug.split('-').map((word) => word[0]).filter(Boolean).join('') || sectionSlug
  return `${tag}-p${partNum}`
}

export function buildPhase4aShardDescription({ featureId, runDir, shard, outputFragmentPath }) {
  const csPrefix = shardCommonSetupPrefix(shard.slug)
  return `You are drafting ONE SHARD of an exhaustive QA plan for ${featureId}. Your shard covers a row-range of the coverage ledger's scenario-bearing floor: **${shard.heading}**. Read this run's evidence before drafting:
- ${runDir}/context/coverage_ledger_${featureId}.md — the floor for coverage. The ledger's PROSE sections (Feature Summary, Known Risks, Entry Points, Environment/Platform Constraints, etc.) are CONTEXT ONLY — read them for background, but do not draft candidates from them; every candidate you author must trace back to one of YOUR rows below.
- ${runDir}/coverage_spine.json — \`platform_matrix\` (surface coordinates) and \`dimensions[]\` (per-axis content dimensions, each \`{id, values[]}\`). You receive the FULL spine even though you own only a row subset — you need it to judge dimension relevance (see below).
- ${runDir}/context/confluence_design_${featureId}.md, design_contracts_${featureId}.md, jira_issue_${featureId}.md (if present).

Your rows:

${shard.sectionContent}

## Exhaustive value-only drafting (mandatory, relevance-scoped)

Baseline duty: every row above gets AT LEAST ONE candidate scenario. Never skip a row.

Per-value duty (relevance-scoped — NOT a cross-product): read \`coverage_spine.json\`'s \`dimensions[]\`. For each dimension, decide whether one of YOUR rows is the row that dimension's values actually describe (e.g. a row whose trigger/outcome is explicitly about "each supported data type" or "each object type" is the relevant row for that dimension; a row about an unrelated capability is not). ONLY on a row that is genuinely relevant to a dimension, author one candidate scenario per spine dimension value of that dimension — value-only, with NO value×surface cross-product — so every declared value is proven by at least one candidate somewhere in the run. If none of your rows are relevant to a dimension, do nothing for that dimension; a sibling shard owning the relevant row carries that duty.

Repeating a row's behavior once per value of a dimension the row has nothing to do with is FORBIDDEN — that is the exact drafting defect this contract exists to prevent. Across the WHOLE exhaustive-drafting run (all shards combined), the expected total scale is approximately 150-250 candidate scenarios — not thousands. If your own shard's candidate count climbs into the hundreds, you are almost certainly expanding irrelevant values on irrelevant rows; stop and re-check relevance before continuing.

Each per-value candidate MUST carry:
- a FIRST leaf \`Applies to:\` line selecting coordinate/mode pairs VERBATIM from \`coverage_spine.json\` \`platform_matrix\`. Grammar:

    ${APPLIES_TO_GRAMMAR_LINE}

- a sibling \`Iterates:\` line (placed after the Applies-to line) naming EXACTLY ONE per-axis dimension id and ONE value, VERBATIM from \`coverage_spine.json\` \`dimensions[]\`. Grammar:

    ${ITERATES_GRAMMAR_LINE}

Author one candidate per value: if a relevant row's dimension declares values [currency, date, integer], emit three candidates, each naming one value on its Iterates line. Each candidate MUST have a DISTINCT scenario title that names its value (e.g. "sort ascending — currency" vs "sort ascending — date") — the downstream phase-4c compress locates blocks by exact title, so identical titles halt the run. Do not collapse values into one scenario; the compress phase (4c) does the collapsing, audited.

## Fragment output (mandatory)

Write ONLY your fragment to ${outputFragmentPath}. Your fragment is a subcategory→scenario→step tree:
- do NOT author the H1 title, the \`| Field | Value |\` metadata table, or the post-compress synthesis table — the orchestrator assembles those (the synthesis table is authored post-compress in 4b).
- when your scenarios need pre-created fixtures, declare them under a \`## Pre-Requisites\` section with \`### \`-named fixture tables; when scenarios share a sign-in/open preamble, factor it into a \`## Common Setup\` section with \`### CS-${csPrefix}-N\` blocks (e.g. \`CS-${csPrefix}-1\`, \`CS-${csPrefix}-2\`...) — \`${csPrefix}\` is YOUR shard-unique prefix, not a shared counter. Reference each block the same way in scenario bullets (e.g. "From Common Setup CS-${csPrefix}-1"). Do NOT use a bare \`CS-N\` id: every other shard also numbers its own Common Setup blocks starting at 1, and the orchestrator union-merges blocks across shards by id — a bare \`CS-1\` from your shard colliding with a different \`CS-1\` from a sibling shard halts the whole assembly (HALT_PHASE4A_SHARD_COLLISION). The orchestrator union-merges these across shards, so declare only what YOUR shard needs.
- every scenario bullet is prefixed with a priority tag \`* <P0>\`..\`* <P3>\` and uses plain user-observable leaf language (no camelCase/all-caps implementation tokens at leaf depth ≥ 8 spaces).
- use this exact indentation grammar: indent 0 = \`- <subcategory>\`; indent 4 = \`* <P#> <scenario>\`; indent 8 = metadata leaves beginning with \`Applies to:\`, \`Iterates:\`, or \`Traces:\`; indent 12 = atomic action steps; indent 16 = their observable expected-outcome leaves. Do not add \`Setup:\`, \`Action:\`, or \`Expected:\` labels.
- under each \`### CS-${csPrefix}-N\` Common Setup heading, indent every setup step exactly 4 spaces. A flush-left \`- \` terminates Common Setup and is interpreted as a new subcategory, so a flush-left setup step invalidates the fragment.
- use the Unicode arrow "→" (U+2192), never the ASCII "->" digraph.

Before returning, import and run the repository's real \`validatePhase4aFragment\` against THIS fragment. Return only after it reports \`ok: true\`; do not substitute bespoke grep checks.

If ${runDir}/context/validator_feedback_phase4a_${featureId}.md exists, read it and address every listed failure first.`
}
