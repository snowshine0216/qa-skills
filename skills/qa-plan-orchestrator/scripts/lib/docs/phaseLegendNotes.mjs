// The hand-authored half of the Phase-Loop Truth Table (S10 finding #9).
//
// Prose lives here; SEQUENCE and COMPLETENESS come from PHASE_ORDER, enforced
// by phaseLegend.mjs. That split is the whole point: a new pipeline phase
// cannot silently go undocumented, because buildPhaseLegendRows throws until
// someone writes it a note — and the note cannot outlive its phase either.
//
// Values are HTML fragments (the doc is HTML); they are spliced into the
// published card verbatim by applyPhaseLegend.mjs. Notes carried over from the
// previously hand-maintained card are kept word-for-word so the generation
// change is not also a content rewrite. The three phases the old card omitted
// — P1, P2, P7 — are the newly authored ones.
export const PHASE_LEGEND_NOTES = {
  phase_0_runtime_setup: {
    label: 'P0',
    note: 'reindex catalog + <strong>promote</strong> drafts (novel→reviewed in place; mergeable→LLM fuse into reviewed base) <em>before</em> wiki retrieval; orchestrator-bridge only. Explainable relevance gates persist selected and rejected <code>wiki_retrieval_decisions</code> (scores, matched terms, contributions, and rejection reasons) so every retrieval can be re-judged after the fact.',
  },
  phase_0_5_ux_preflight: {
    label: 'P0.5',
    note: 'hash-bound <code>--figma-frames-dir</code> PNGs take precedence and complete the gate as <code>provided_local_frames</code> with no live probe; otherwise a <code>--figma-url</code> requires authenticated access, <code>--allow-provisional-ux</code> marks PROVISIONAL, or the run <strong>HALTs exit 3</strong>',
  },
  phase_1_evidence_gathering: {
    label: 'P1',
    note: 'spawns the source-family agents in parallel (one <code>SPAWN_MANIFEST</code> · <code>Promise.all</code>) → <code>context/*.md</code>; sibling QA-plan retrieval is <strong>disabled by default</strong> and runs deterministically only with <code>--with-sibling-plans</code>',
  },
  phase_2_artifact_index: {
    label: 'P2',
    note: 'scans material outputs and builds <code>artifact_lookup_&lt;KEY&gt;.md</code> from append-only trace I/O — producers, consumers, declared status, and sibling XMind provenance are evidence-derived; every later phase resolves evidence through this index rather than globbing the run dir.',
  },
  phase_2_5_coverage_spine: {
    label: 'P2.5',
    note: 'feature type and <code>capability_applicability</code> come only from an operator declaration or persisted decision; an unknown or unconfirmed decision <strong>halts</strong> (there is no inference). Dimensions then source capability-matrix → <strong>opt-in selected sibling QA plans</strong> → taxonomy backstop, with unresolved rows surfaced as top-level <code>unconfirmed[]</code>; <code>operator_overrides</code> merge forward on every regen and sibling manifest provenance validates before any spine swap',
  },
  phase_clarification: {
    label: 'Clarify',
    note: 'post-spine semantic gate: spawn analysis for candidate claims, ingest clarification, overlay accepted applicability onto the live spine, and <strong>halt unresolved blockers (exit 9)</strong>',
  },
  phase_3_coverage_mapping: {
    label: 'P3',
    note: 'ledger seeded from spine rows; every wiki article dispositioned in <strong>## Prior Knowledge Applied</strong> (validator-gated); then <strong>priority budget</strong> → task.priority_budget',
  },
  phase_4a_subcategory_draft: {
    label: 'P4a',
    note: 'candidate draft. Exhaustive mode shards a draft per relevant spine value; legacy mode is a single-pass subcategory draft. <em>No reviewer in this branch</em> — deterministic validators retain Applies-to values selected from spine <code>platform_matrix</code>. → <code>drafts/qa_plan_phase4a_r{N}.md</code>',
  },
  phase_4c_compress: {
    label: 'P4c',
    note: '<strong>conditional — exhaustive mode only.</strong> Compresses same-behavior candidate scenarios into one Iterates-carrying scenario, keeping them separate on divergent expected results. This is the phase that makes the pipeline 15 executed rather than 14 unconditional.',
  },
  phase_4b_top_category_draft: {
    label: 'P4b',
    note: 'top-category draft — runs after P4c in exhaustive mode, straight after P4a in legacy mode. Canonical layering validators + checklist stubs. → <code>drafts/qa_plan_phase4b_r{N}.md</code>',
  },
  phase_v5_analyze: {
    label: 'v5-A',
    note: 'Dynamic-template-v5 evidence analysis after the coverage spine. Mechanical prepare runs inside this phase.',
  },
  phase_v5_outline: {
    label: 'v5-O',
    note: 'Plan outline + <strong>outline gate</strong> (ADR 0037): code-built layer skeleton, agent-proposed subcategories and evidence assignments. A clean outline continues; a problem halts for an operator edit of <code>plan_outline.md</code>.',
  },
  phase_v5_draft: {
    label: 'v5-D',
    note: 'Dynamic-template-v5 draft. Replaces Current QPO 4a / 4c / 4b on a <code>simplified</code> run.',
  },
  phase_v5_review: {
    label: 'v5-R',
    note: 'Dynamic-template-v5 conditional review. Reserved so a no-review run shows <code>not_run</code>, the same as 4c on a non-exhaustive Current QPO run.',
  },
  phase_v5_refactor: {
    label: 'v5-F',
    note: 'Dynamic-template-v5 <strong>conditional</strong> refactor. Reserved so a no-review run shows <code>not_run</code>. Replaces Current QPO 5a / 6 on a <code>simplified</code> run.',
  },
  phase_4_5_xf_audit: {
    label: 'P4.5',
    note: 'retrieves XF reservoir (catalog already fresh from P0), then <strong>mergeXfInjections</strong> creates next draft round',
  },
  phase_5a_review_refactor: {
    label: 'P5a',
    note: 'qa-reviewer (report-only) ⟶ qa-refactor (edit-only) loop until accept; fresh-spawn attempts cap <strong>5</strong> (<code>FQPO_PHASE_MAX_ATTEMPTS</code>; cached-resume revalidations don\'t count); removals need a coverage-preservation sidecar',
  },
  phase_5b_checkpoint_refactor: {
    label: 'P5b',
    note: 'checkpoint audit on the same reviewer/refactor pair; verdict ∈ {accept, return phase5b}. Then XF reconciliation (non-LLM, non-fatal) writes review-overridden patterns to <code>xf_audit_feedback.jsonl</code>.',
  },
  phase_6_quality_refactor: {
    label: 'P6',
    note: 'final synthesis + <strong>spine gate</strong> (vocabulary + coverage) + <strong>budget band</strong> (≤1× pass · ≤1.25× warn · &gt;1.25× fail)',
  },
  phase_7_finalization: {
    label: 'P7',
    note: 'promotes latest draft → <code>qa_plan_final.md</code> + Execution Contract v3 sidecar; qa-dep-classifier emits <code>objects_to_create.json</code>; parity-map persist; <strong>capability-draft promote gate</strong> (human-confirmed); <code>refine_evidence_manifest.json</code> baseline write; Feishu/Teams notify; then — as a follow-up dispatch step, not inside <code>runPhase7</code> itself — the <strong>post-finalization wiki hook</strong>. <code>--refine</code> runs that same hook (S10 finding #3); before S10 it ran none of it.',
  },
}

// Cross-cutting, not a phase — rendered as an untagged footer row so it stays
// in the card without pretending to be a PHASE_ORDER entry.
export const PHASE_LEGEND_FOOTER =
  'Validator failure on any phase triggers <strong>round+1 re-spawn</strong> of that same phase (rejected output archived <code>.rejected-&lt;ts&gt;</code>)'
