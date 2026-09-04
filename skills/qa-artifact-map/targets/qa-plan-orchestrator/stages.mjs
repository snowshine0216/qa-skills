// Stage metadata is drift-guarded against qa-plan-orchestrator/SKILL.md.
export const stages = [
  { stageId: 'phase0', name: 'Runtime Setup', description: 'Reindex knowledge catalog + promote pending drafts, load task state, retrieve wiki knowledge, write runtime setup artifacts', agents: 'qa-wiki-compiler (mergeable-draft fuse, optional)' },
  { stageId: 'phase0_5', name: 'UX Evidence Preflight Gate', description: 'Gate the run on Figma/UX evidence when a design link is supplied; `--allow-provisional-ux` is the escape hatch', agents: 'uxAccessProbe.mjs (browser probe, not an LLM subagent)' },
  { stageId: 'phase1', name: 'Evidence Gathering', description: 'Spawn source-family agents (Jira, Confluence, GitHub, Figma) in parallel', agents: 'jira-source-family, confluence-source-family, github-source-family, figma/ux-source-family (general-purpose agents)' },
  { stageId: 'phase2', name: 'Artifact Index', description: 'Build artifact lookup table from context directory', agents: '(none - deterministic script)' },
  { stageId: 'phase2_5', name: 'Coverage Spine Resolver', description: 'Resolve the feature decision and coverage spine (ADR 0025); runs the capability-evidence lane', agents: 'qa-spine-resolver' },
  { stageId: 'phaseclarification', name: 'Requirements clarification', description: 'Post-spine semantic gate: derive/ingest clarification, overlay applicability, halt unresolved blockers (exit 9)', agents: '(none - deterministic validator/ingest gate)' },
  { stageId: 'phase3', name: 'Coverage Mapping', description: 'Generate coverage ledger from evidence artifacts', agents: 'general-purpose LLM agent (phase3 sub-agent)' },
  { stageId: 'phase4a', name: 'Subcategory Draft', description: 'Produce subcategory-only QA plan draft', agents: 'general-purpose LLM agent (phase4a sub-agent)' },
  { stageId: 'phase4c', name: 'Compress (exhaustive draft only)', description: 'Mechanically group same-behavior exhaustive-4a candidates and merge them via the `qa-compress` agent; audited, flag-gated (`FQPO_EXHAUSTIVE_DRAFT=1`), runs between 4a and 4b. **Conditional** — dispatched only when `task.json` carries a `drafting_mode: exhaustive` stamp', agents: 'qa-compress' },
  { stageId: 'phase4b', name: 'Top-Category Draft', description: 'Group Phase 4a output into canonical top-layer labels', agents: 'general-purpose LLM agent (phase4b sub-agent)' },
  { stageId: 'phase4_5', name: 'XF Audit', description: 'Audit the draft against the retrieved cross-functional pattern reservoir (`qa-xf-auditor`); default-on, runs between 4b and 5a', agents: 'qa-xf-auditor' },
  { stageId: 'phase5a', name: 'Review & Refactor', description: 'Audit context artifacts, refactor draft, produce review notes', agents: 'qa-reviewer + qa-refactor' },
  { stageId: 'phase5b', name: 'Checkpoint Refactor', description: 'Evaluate shipment-readiness checkpoints, refactor draft', agents: 'qa-reviewer + qa-refactor' },
  { stageId: 'phase6', name: 'Quality Refactor', description: 'Final layering, few-shot cleanup, promotion-readiness', agents: 'general-purpose LLM agent (phase6 sub-agent)' },
  { stageId: 'phase7', name: 'Finalization', description: 'Promote best draft to `qa_plan_final.md`, emit hash-bound `qa_automation_requirements.json` and always-emitted `qa_clarification_closure.json`, send Feishu notification (Teams optional via `NOTIFY_TEAMS=true`)', agents: 'qa-dep-classifier + qa-wiki-compiler (optional)' },
]
