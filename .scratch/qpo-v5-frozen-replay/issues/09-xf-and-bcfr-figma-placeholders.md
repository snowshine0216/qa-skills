# How may the adapter satisfy v5 XF and BCFR Figma without recapture?

Type: grilling
Status: resolved
Blocked by: 07

## Question

Given [How do golden-backtest-v1 frozen inputs project into a v5 six-family snapshot?](02-frozen-inputs-to-v5-snapshot.md): v5 `prepare` fail-closes unless every one of the six families is present. Frozen evidence has no `xf_audit.json` (only empty locked `xf_knowledge.json`), and BCFR-4963 has locked Figma N/A with no `figma_metadata` in the lock. Frames at `context/figma/frames/` also fail the v5 matcher.

If [May this experiment change the recorded v5 harness?](07-harness-change-policy.md) keeps the six-family ceiling, what may the adapter write so those two holes do not become invented evidence? Options include: a placeholder derived only from the locked empty XF projection and the locked BCFR N/A reason; changing v5 to allow a family-level N/A; or dropping XF / Figma from the required set for this replay.

## Answer

Reuse every Frozen-evidence file that already materializes onto a v5 matcher path, byte-for-byte: jira, confluence, github, wiki, and BCVE-6124 / BCED-5432 `figma_metadata`. Extra families may stay on disk and are dropped by matchers.

The two holes get a Lock witness: a matcher-satisfying file the Input adapter writes whose only claim is a fact already in Frozen evidence or the lock. Not a Placeholder (that is an XF template slot). The file must not name the adapter. Invented evidence is a write constraint only; Similarity-bar contamination stays foreign-feature IDs in the plan.

XF, all three cases — mint only run-root `xf_audit.json` from the locked empty intake (`articles: []`):

```json
{
  "schema_version": 1,
  "feature_key": "<CASE>",
  "reservoir_size": 0,
  "verdicts": [],
  "reservoir_status": "empty"
}
```

Do not copy trial `qpo/xf_audit.json`. Do not rewrite `xf_knowledge.json`. Do not write `xf_audit_summary.json` or `xf_feature_keyword_bag.json`.

BCFR-4963 Figma — write `context/figma_metadata_BCFR-4963.md`:

```markdown
# Figma Metadata: BCFR-4963

No approved Figma design exists for BCFR-4963.
```

No URL, no frame table, no DEFERRED-EVIDENCE. Do not copy staging extras.

Out of budget, already locked by [May this experiment change the recorded v5 harness?](07-harness-change-policy.md): family-level N/A, dropping XF or Figma, remapping BCVE/BCED frames.

## Comments

- 2026-08-17: [May this experiment change the recorded v5 harness?](07-harness-change-policy.md) resolved adapter-only. Six-family ceiling stays. Changing v5 to allow a family-level N/A, or dropping XF / Figma from the required set, is out of budget. This ticket is unblocked and is only: what placeholder the adapter may write from the locked empty XF projection and the locked BCFR Figma N/A reason.
- 2026-08-17: claimed. Grilling opened on what the Input adapter may write for XF (all three cases) and BCFR-4963 Figma. Facts: `validateSnapshot` only requires a matcher path per family; it hashes bytes and does not schema-check JSON. Analyze requires every SourceFamily `disposition: 'used'` with non-empty `source_refs`; lenses may be `not_applicable`, families may not. Locked XF is empty on all three cases (`articles: []`, same 21-byte projection digest). BCFR Figma is locked N/A with reason `No approved Figma design exists for BCFR-4963.`; tracked corpus has no `figma_metadata`. Similarity-bar contamination is foreign-feature IDs in the plan, not invented evidence. Glossary **Placeholder** already means an XF template slot — do not reuse that word. DEFERRED-EVIDENCE means capture pending; BCFR is locked N/A, not pending. Frame remaps for BCVE/BCED are out of this ticket.
- 2026-08-17: Q1 = lock-derived meaning only (v5-readable shape allowed; no frames, articles, verdicts, URLs, or dummy evidence strings). Q2 = write constraint only; Similarity bar contamination stays foreign-feature IDs. Round 2 asks the XF file set and body, the BCFR Figma body, the glossary term, and whether the snapshot file may name the adapter.
- 2026-08-17: operator asked whether Q3/Q4 can reuse golden-backtest-v1 evidence with no change. Clarified: every family that already materializes onto a v5 matcher path is reused byte-for-byte (jira, confluence, github, wiki, BCVE/BCED `figma_metadata`). XF locked files land at `context/xf_knowledge*.json` and do not match. BCFR Figma has no locked file (`status: not_applicable`). Trial `qpo/xf_audit.json` is Current QPO output, not Frozen evidence. Re-asked Q3/Q4 as hole-fills on top of that reuse.
- 2026-08-17: Q3 = mint only run-root `xf_audit.json` from locked empty intake (empty-audit object; do not copy trial `qpo/` or rewrite `xf_knowledge.json`). Q4 = write `context/figma_metadata_BCFR-4963.md` with heading plus lock reason only; BCVE/BCED figma_metadata reused as-is. Q5 (term) and Q6 (adapter named in file) still open.
- 2026-08-17: Q5 = Lock witness. Q6 = file must not name the adapter. Operator confirmed the lock. Glossary: Lock witness. Resolved.
