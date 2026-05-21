# SKIPPED — out-of-scope items for this autodev run

Items listed here came from the source spec but are deliberately not implemented by autodev. They require human input, end-to-end runtime validation, or actions that happen after this autodev run completes.

| What | Why skipped | Re-entry hint |
|------|-------------|---------------|
| Stage B — seed reservoir on 3–5 historical features (§7.2) | Requires human QA-architect review of every emitted draft article using the 5-question rubric. Promotion (`draft` → `published`) is the gate; autodev cannot apply judgment. | Operator runs `bash skills/qa-plan-gap-miner/scripts/run.sh <KEY>` per selected feature after Stage A merges, then reviews drafts in `knowledge/cross_functional/`. |
| Stage C — end-to-end validation on a new upcoming feature (§7.3) | Requires "one upcoming feature with no plan yet" + an external QA reviewer. Real-world signal, not code. | After Stage B promotes ~10–20 articles, run QPO with `FQPO_XF_AUDIT_ENABLED=true` on the next upcoming feature and apply the §7.3 go/no-go criteria. |
| Stage D — flip `FQPO_XF_AUDIT_ENABLED` default to `true` + write runbook + add negative-control fixture (§7.4) | Trivial code (one-line default change) but gated by Stage B + C success. Best done as a separate human-driven PR. | Once Stage C passes go/no-go: edit `isXfAuditEnabled()` default, write runbook to `docs/agents/`, snapshot the negative-control fixture into `benchmarks/`. |
| Modifying `defects-analysis` skill | Source spec §2 non-goal — the closed loop reads its output but does not change its behavior. | N/A. |
| Cross-feature deduplication beyond what gap-miner can do | Source spec §2 non-goal — within-run + across-run dedup is the contract. Anything else is human curation. | Operator periodic curator pass per §7.5 risk row: `status: deprecated`. |
| Automated promotion of new patterns | Source spec §2 non-goal — human review is the gate between `draft` and `published`. | Stay manual; never automate. |
