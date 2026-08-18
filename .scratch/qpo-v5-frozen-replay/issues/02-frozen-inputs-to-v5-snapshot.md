# How do golden-backtest-v1 frozen inputs project into a v5 six-family snapshot?

Type: research
Status: resolved
Blocked by:

## Question

For BCVE-6124, BCFR-4963, and BCED-5432, which already-locked frozen files satisfy Dynamic-template-v5's six family matchers (jira, confluence, github, figma, wiki, xf), which extra plan-quality families would be dropped, and what adapter would produce a valid v5 snapshot without recapture?

Compare the v5 `prepare` / `buildSourceSnapshot` contract with both the tracked corpus at `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/frozen-inputs/` and the trial `approved-inputs` / `qpo-phase1` projections under the primary-checkout output tree. Record missing matchers (especially XF, which v5 expects as `xf_audit*.json` while plan-quality freezes `xf_knowledge.json`), Figma N/A for BCFR-4963, and whether the answer-key firewall forbids any file the adapter would copy.

## Answer

Tracked Frozen evidence already has the five QPO-native families v5 can match (jira issue + related, confluence_design, github diff/traceability/raw_diff, figma_metadata except BCFR, wiki_knowledge_<KEY>). None of it sits on v5 paths until the existing trial-manifest materializer copies `source_path` → `target_path`. XF is the hard miss: v5 wants run-root `xf_audit*.json`, plan-quality freezes empty `xf_knowledge.json` / `{"articles":[]}`. BCFR Figma is locked N/A, and v5 has no family-level N/A, so the adapter must write a placeholder `context/figma_metadata_BCFR-4963.md`. Capability, knowledge_pack, deep_research, supplemental_research, google_maps_research, design_contracts, catalogs, frames at `context/figma/frames/`, and the knowledge snapshot are dropped. The answer-key firewall does not forbid any file that adapter would copy. Do not use primary `frozen-inputs/` (BCVE wiki still has credentials) or trial `qpo/xf_audit.json` (Current QPO pipeline output).

Findings: `.scratch/qpo-v5-frozen-replay/research/02-frozen-inputs-to-v5-snapshot.md`  
Branch: `research/frozen-inputs-to-v5-snapshot`  
Commit: `86baf052fc54071e2b3a56326561a61d63d7f25b`

## Comments
