// Flag-on (FQPO_EXHAUSTIVE_DRAFT=1) phase-4b description builder (item 003, RD-Q1). SEPARATE
// builder — legacy phase4b.mjs stays byte-untouched. Same canonical top-layer grouping as legacy,
// but: NO priority-budget directive (criterion 3), and it AUTHORS the ## Journey Synthesis Table
// from the compressed draft (post-compress titles are final; the JST-present check relocates from
// 4a to 4b). Renders the byte-pinned Iterates grammar from the shared constant.
import { ITERATES_GRAMMAR_LINE } from './iteratesGrammar.mjs'

export function buildPhase4bExhaustiveDescription({ featureId, runDir, paths, task, featureTokenBlock }) {
  return `If ${runDir}/context/validator_feedback_phase4b_${featureId}.md exists, the previous attempt of this phase failed post-validation; read it in full and address every listed failure before authoring this round's draft.

Read ${paths.inputDraftPath} (the COMPRESSED exhaustive draft — phase 4c has already merged same-behavior per-value candidates), group its scenarios into canonical top-layer labels, preserve subcategory and scenario granularity, and write ${paths.outputDraftPath}. Grouping and refactor may not silently shrink coverage. Few-shot cleanup belongs to Phase 6, not this phase.

Subcategory cohesion rule: keep an entire subcategory under ONE canonical top layer based on its primary concern. Em-dash variant subcategories are distinct and may go to different top layers. Read references/phase4b-contract.md.

Standard QA checklist: after grouping, append these stub sections if not already covered — Platform (Workstation min; mobile app clients + Android when mobile-applicable), Upgrade (version-range stub), UI Responsive (Mobile View + Tablet View when the feature has UI), Pendo (Analytics Tracking Verification). Collapse to a single \`not applicable — <reason>\` line when evidence does not cover an area. Read references/standard-qa-checklist.md.

## Surface×mode matrix (mandatory)

Preserve every scenario's \`- Applies to: <Surface-coordinate>/<mode>; …\` first leaf line VERBATIM while grouping — do not rewrite, drop, or merge it into prose. The matrix IS the roll-up: fold in or reject any scenario that claims cross-surface consistency in prose. New stub scenarios follow the same rule — give each a concrete \`Applies to:\` line selected verbatim from \`${runDir}/coverage_spine.json\`'s \`platform_matrix\`.

Likewise, preserve every scenario's \`Iterates:\` declaration line(s) VERBATIM while grouping — never rewrite, drop, merge into prose, or fold into another scenario. The grammar is exactly:

    ${ITERATES_GRAMMAR_LINE}

## Common Setup preservation (mandatory)

If ${paths.inputDraftPath} contains a \`## Common Setup\` section, copy it into ${paths.outputDraftPath} verbatim, in the same position. Do not merge, rename, renumber, or empty a \`CS-N\` entry.

Canonical top-layer list (every one MUST appear as a top-level bullet): EndToEnd, Core Functional Flows, Error Handling / Recovery, Regression / Known Risks, Compatibility, Security, i18n, Accessibility, Performance / Resilience, Out of Scope / Assumptions. Omitting any is a validator failure. When a layer has no direct evidence, emit a single stub scenario (with a concrete \`Applies to:\` line) or a rationale row inside Out of Scope / Assumptions.

## Journey Synthesis Table (author it now — post-compress titles are final)

The compressed draft's scenario titles are now final (phase 4c has done all merging), so author the \`## Journey Synthesis Table\` in ${paths.outputDraftPath} now. Emit a literal \`## Journey Synthesis Table\` heading followed by a markdown table with at least one row per user journey. Required columns:

    journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification

VERBATIM CHAIN-SEGMENT RULE: every \`→\`-separated segment in a chain cell MUST be a verbatim scenario title from this same draft (the text after the \`<P?>\` tag). When a journey has no interruption/recovery link, use a single em-dash \`—\` and document the reason in \`na_justification\`. Use the Unicode arrow "→" (U+2192), never the ASCII "->" digraph. See references/journey-synthesis-contract.md.

Out of Scope / Assumptions must be a 3-level tree (top-layer → subcategory → scenario with \`<P?>\` tag → steps). Never collapse subcategory and scenario into one level. Do not write \`## Usage\` inside the draft.${featureTokenBlock}`
}
