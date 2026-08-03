# Stage 8 evidence — release backfill, documentation, and handoff

## Milestone

The configured 26.08 release is fully synchronized and reviewable; its source,
knowledge, and benchmark boundaries are documented; all detailed offline
retrieval/golden suites pass; the dashboard is operational; rollback is proven;
and the permanent verification report is reproducible from machine evidence.

## Delivery

- Branch: `codex/confluence-knowledge-corpus-s8`
- PR: [#623](https://github.com/xuyin_mstr/qa-skills/pull/623)
- Target: `main`
- Version: `0.16.5.0`
- Final merge: tracked by the linked PR (pending when this evidence commit was written)

## Live release rehearsal

- Final first run: `20260803T174755143Z`; final no-op run:
  `20260803T174842837Z`.
- Both resolved source snapshot
  `sha256:9afa3c0dbf96f1da4f0894c76cebe711749d69a1d21482de0cd628470b66cf8f`.
- Discovered/accounted/mirrored/classified/indexed/dispositioned: 17/17 at
  every boundary; source failures: 0.
- Attachments: 41 total; XMind: 30 eligible, 30 converted, 0 repaired, 0
  waived, 0 unresolved. Eleven ordinary attachments are explicitly
  unsupported; seven pages explicitly have no attachment.
- The no-op run reported 17 unchanged pages, 0 writes, and 0 downloads.
- Configured worker maxima were observed at page 4, attachment 2, XMind 2.

The reviewed inventory is
`docs/2026-08-03-confluence-knowledge-corpus/release-26.08-inventory.md`.
All 17 rows include page version, attachment/XMind status, classification,
planes, client surfaces, backend components, product objects, knowledge
disposition, and golden status. Document-object pages are 6437175684,
6526501306, and 6534529248; `P0-document-object` passes.

## Evaluation and governance

- Phase 0: 14/14 passed; macro precision/recall/NDCG 1.0; negative hits 0.
- Phase 4.5: 11/11 passed; macro precision/recall/NDCG 1.0; negative hits 0.
- Golden suite: five approved references passed; three candidates stayed
  visible and unscored.
- Leak guards: 11/11 mutations detected; network attempts 0.
- Deterministic digest:
  `aacc8a1260e76ac1536f6b136d2595eaf62aac02f8401e954ff0769cf2f68aa1`.
- All 17 release knowledge proposals remain staged. Stage 8 published none.
  The previously approved XF example retains its exact reviewer event, owning
  skill, source lineage, and no-regression shadow gate.

## Dashboard and documentation

- Dashboard/API/browser: 64 focused tests passed; 4/4 browser flows passed.
- Parity: 17/17 pages and 132/132 source/staging/live artifact previews;
  all 33 latest evaluation cases and four output formats remain reachable.
- Accessibility: six required views, zero serious/critical findings, zero
  narrow-layout overflow.
- Final eyeball capture:
  `output/verification/confluence-corpus/s8/final-dashboard.png`.
- Documentation drift check: 12 command/ownership contracts across eight
  governed documents, zero missing tokens and zero broken local links.
- Operations, review/promotion, baseline governance, release inventory, and
  documentation matrix are committed. `sync-confluence --help` now documents
  the public `--report` and `--retry-failed` options used by those runbooks.

## Recovery and quality gates

- Prior snapshot: Stage 6 `all-1` loaded twice without mutation and matched
  `all-2`; both digest to the deterministic value above; network attempts 0.
- Functional size: 50 production modules checked; zero module/function
  violation after extracting two pre-existing oversized functions.
- Strategy-knowledge: 82 files, 489 tests passed.
- Gap-miner: 33 files, 176 tests passed.
- Orchestrator: 525 files, 5,459 tests passed plus one expected skip.
- Dashboard/security/frontmatter focused gate: 7 files, 64 tests passed.
- Full repository: 1,473 Vitest files passed plus one skipped; 17,412 tests
  passed plus 12 skipped; 12 isolation suites, 138 Bats tests, and 13 cleanup
  checks passed.
- `git diff --check`: exit 0.

The plan's original orchestrator command loaded its package config from the
repository root, shifting relative setup paths outside the worktree and causing
pre-test imports to fail. The supported repository-root invocation was recorded
in the plan and passed. A package-prefix attempt also exposed a pre-existing
cwd-sensitive agent-definition test; neither failed invocation is counted as a
product gate.

## TDD and adversarial review

Red tests first captured the missing evaluator verb, report/snapshot/size/doc
utilities, release version/facets, accurate dashboard index wording, and sync
help options. The final direct adversarial review (subagents unavailable under
the session policy) found and fixed inaccurate golden-index wording, omitted
page versions/facets, undocumented `--report`, the mistaken `--retry` spelling,
and the invalid planned orchestrator invocation.

## Coverage map

- Complete release inventory: live/no-op sync plus 17-row reviewed document.
- XMind recovery: terminal ingest ledger and zero-unresolved gate.
- Safe fusion: staging/publication boundary and governance rehearsal.
- Retrieval/golden quality: 33 cases, 11 mutations, deterministic offline run.
- Dashboard completeness: index/API/UI parity, browser/a11y, final screenshot.
- Documentation durability: runbooks, ownership matrix, automated link/token
  drift check, generated report integrity.
- Recovery and maintainability: immutable prior snapshot, size gate, full suite.

## Exit decision

**PASS.** Stage 8 and the nine-stage program have no unresolved P0/P1 item or
XMind failure. All mandatory automated and eyeball evidence is preserved; only
the Stage 8 PR/merge metadata remains to be filled during shipping.
