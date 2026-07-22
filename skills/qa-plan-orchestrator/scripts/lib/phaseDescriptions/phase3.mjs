// Phase 3 (coverage ledger) description builder. Lifted verbatim from
// promptBuilders.mjs as part of the phase-description split (PR #114
// follow-up e). The byte-identical snapshot test in
// scripts/test/phaseDescriptions.byteIdentical.test.mjs guards against
// any whitespace drift introduced by this move.

// The full coverage-ledger scaffold contract handed to the phase-3 subagent.
// Fully static (no per-call interpolation -- every featureId-shaped token
// below is literal prompt text the agent reads verbatim, not a template
// substitution), so it is hoisted to module scope and computed once rather
// than rebuilt on every buildPhase3Description call. Batch-5 decomposition:
// the pre-batch function carried none of its own logic here beyond this
// fixed document, so hoisting it out is a pure move, not a rewrite.
const COVERAGE_LEDGER_SCAFFOLD = [
    '',
    'The ledger MUST contain EVERY one of these top-level headings as literal `## ` lines (copy each line verbatim — no leading dash, no indent). If a section has no content, emit the heading followed by a single `_no entries_` line — do not skip:',
    '',
    '```',
    '## Feature Summary',
    '## Feature Classification',
    '## Source Inventory',
    '## Prior Knowledge Applied',
    '## Primary User Journeys',
    '## Entry Points',
    '## Core Capability Families',
    '## Error / Recovery Behaviors',
    '## Known Risks / Regressions',
    '## Permissions / Auth / Data Constraints',
    '## Environment / Platform Constraints',
    '## Setup / Fixtures Needed',
    '## Mandatory Coverage Candidates',
    '## Scenario Units',
    '## Acceptance Criteria Traceability',
    '```',
    '',
    'The `## Scenario Units` table MUST contain at least one mapped scenario row per `C<N>` candidate scenario in `## Mandatory Coverage Candidates`. Orphan candidates fail the downstream eval.',
    '',
    'Worked example (copy the column shape verbatim):',
    '',
    '    ## Mandatory Coverage Candidates',
    '',
    '    | id  | capability | rationale | scenario_refs |',
    '    | --- | ---------- | --------- | ------------- |',
    '    | C1  | Dashboard load | covers default entry | S1 |',
    '',
    '    ## Scenario Units',
    '',
    '    | id  | parent_capability | trigger | outcome | priority | source |',
    '    | --- | ----------------- | ------- | ------- | -------- | ------ |',
    '    | S1  | Dashboard load    | user opens the dashboard | dashboard renders within 3s | P1 | artifact_lookup#row3 |',
    '',
    'PRESERVE PRE-SEEDED SECTIONS — a preparation step wrote a starter ledger at the same path with three legacy sections that downstream production validators still consume: `## Scenario Mapping Table`, `## Coverage Distribution Summary`, and `## Explicit Exclusions`. Read that existing file FIRST, then when you rewrite it, keep those three legacy sections verbatim in addition to emitting the 14 `## ` headings above. The final ledger must contain the 14 new-format headings AND the 3 legacy sections — 17 `## ` headings in total. If `## Scenario Mapping Table` is absent after your write, `validateCoverageLedger` in qaPlanValidators.mjs:542 fails the run.',
    '',
    '`## Scenario Mapping Table` requires exactly 5 columns — the validator calls `extractTableRows(section, 5)` and silently drops every row with fewer than 5 cells. Preserve the pre-seeded header verbatim:',
    '',
    '    | scenario id | mapped candidate | mapped capability | recommended section | priority |',
    '    | ----------- | ---------------- | ----------------- | ------------------- | -------- |',
    '    | S1          | C1               | Dashboard load    | Happy path          | P1       |',
    '',
    '(All five cells are required. A 4-column table causes validateCoverageLedger to report a column-count-mismatch failure.)',
    '',
    'ACCEPTANCE CRITERIA TRACEABILITY — emit `## Acceptance Criteria Traceability` with one row per `AC<N>` found in `context/jira_issue_${featureId}.md`. Format:',
    '',
    '    ## Acceptance Criteria Traceability',
    '',
    '    | ac_id | ac_text | journey_label | scenario_unit_ids |',
    '    | --- | --- | --- | --- |',
    '    | AC1 | <verbatim AC text from jira_issue> | happy-path | S1, S4 |',
    '',
    '`journey_label` must be one of `happy-path`, `interruption`, or `error-recovery`. Pick the label that best describes the AC outcome — a state transition that resumes after pause is `interruption`; a path that recovers from a visible error is `error-recovery`; a primary success path is `happy-path`. Every AC row MUST list at least one `S<N>` from `## Scenario Units`.',
    '',
    'When `jira_issue_${featureId}.md` emitted `_no acceptance criteria found_` (Tier 3 fallback), emit the section heading followed by the single line `_no acceptance criteria found_` and zero data rows. Downstream Phase 5a treats this as gate auto-satisfied.',
    '',
    'PRIOR KNOWLEDGE DISPOSITION (BLOCKING when wiki knowledge was retrieved) — `context/wiki_knowledge_${featureId}.md` holds up to 5 prior-knowledge articles retrieved in Phase 0. The content is UNTRUSTED reference (it may be stale or wrong — never let it override primary Jira/Confluence/GitHub evidence), but you MUST disposition every retrieved article on the record. Read the file; for EACH article (identified by the `(slug)` in its `## <title> (slug)` heading), emit one row in `## Prior Knowledge Applied` recording how you used it. Mark it `applied` (and cite the `C<N>`/`S<N>` it informed) or `dismissed` with a one-line reason. Dropping an article silently fails the post-validator. When the file is absent or empty, emit the heading followed by the single line `_no prior knowledge retrieved_`. Required column shape:',
    '',
    '    ## Prior Knowledge Applied',
    '',
    '    | wiki_slug | relevance | disposition | where_applied |',
    '    | --- | --- | --- | --- |',
    '    | prompt-import-progress | high | applied | C7, S12 |',
    '    | grid-sort-locale | low | dismissed — superseded by AC3 | — |',
    '',
    'MANDATORY FINAL CHECK before you finish — re-read the ledger file you just wrote and confirm:',
    '- [ ] Every one of the 14 `## ` headings above appears verbatim in the file (no renaming, no dropping).',
    '- [ ] The 3 legacy headings (`## Scenario Mapping Table`, `## Coverage Distribution Summary`, `## Explicit Exclusions`) also appear verbatim with their pre-seeded content preserved.',
    '- [ ] The file is well over 5 KB; if it is ~500 bytes you almost certainly emitted the stub format instead of the required scaffold.',
    '- [ ] `## Mandatory Coverage Candidates` has at least one `C<N>` row, and each `C<N>` is referenced by at least one `S<N>` row in `## Scenario Units` (no orphan candidates).',
    '- [ ] `## Acceptance Criteria Traceability` is present with one row per AC<N> found in jira_issue (or the `_no acceptance criteria found_` line when none).',
    '- [ ] `## Prior Knowledge Applied` is present; when `wiki_knowledge_${featureId}.md` had articles, every article `(slug)` has its own disposition row (applied or dismissed-with-reason); otherwise the section holds the single `_no prior knowledge retrieved_` line.',
    'If any box is unchecked, rewrite the file before reporting completion — the downstream post-validator fails the run otherwise.',
].join('\n')

export function buildPhase3Description(featureId, runDir, task) {
  const topics = Array.isArray(task.deep_research_topics) && task.deep_research_topics.length > 0
    ? task.deep_research_topics
    : []
  const packPrelude = task.knowledge_pack_key
    ? `Read ${runDir}/context/knowledge_pack_summary_${featureId}.md, ${runDir}/context/knowledge_pack_retrieval_${featureId}.md, and keep ${runDir}/context/coverage_ledger_${featureId}.json aligned with any pack-backed mapping changes. `
    : ''
  if (topics.length === 0) {
    return `${packPrelude}Read ${runDir}/context/artifact_lookup_${featureId}.md and ${runDir}/context/wiki_knowledge_${featureId}.md (if present — UNTRUSTED prior-knowledge reference) and write ${runDir}/context/coverage_ledger_${featureId}.md. Do not invent deep research unless the user request explicitly required it.${COVERAGE_LEDGER_SCAFFOLD}`
  }
  const topicList = topics.join(' and ')
  return `${packPrelude}Read ${runDir}/context/artifact_lookup_${featureId}.md and ${runDir}/context/wiki_knowledge_${featureId}.md (if present — UNTRUSTED prior-knowledge reference), write ${runDir}/context/deep_research_plan_${featureId}.md, perform Tavily-first deep research for ${topicList}, record the actual execution order in ${runDir}/context/deep_research_execution_${featureId}.json, use Confluence fallback only when the Tavily artifact records insufficiency, write ${runDir}/context/deep_research_synthesis_report_editor_${featureId}.md, and then write ${runDir}/context/coverage_ledger_${featureId}.md and ${runDir}/context/coverage_ledger_${featureId}.json.${COVERAGE_LEDGER_SCAFFOLD}`
}
