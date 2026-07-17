# phase2_5-integration offline benchmark report

Generated: 2026-07-16T23:52:11.055Z

Overall: **PASS** (19/19 scenarios)

## Committed parity-map shard dir — byte-identity check

**PASS** — 2 shard(s), byte-identical before/after

## Per-scenario results

| # | id | status | description | failures |
| --- | --- | --- | --- | --- |
| 1 | mapped-parity-port-used | PASS | mapped parity-port -> article injected, consumed pairs validated, used | — |
| 2 | unmapped-draft-adoption | PASS | unmapped parity-port + recorded draft + fetch manifest -> draft persisted, map upserted, used, pending-review stamped | — |
| 3 | enhancement-mapped-required-used | PASS | enhancement with a mapped legacy capability -> applicability required, lane runs, used | — |
| 4 | enhancement-explicit-not-applicable | PASS | enhancement with stored capability_applicability=not-applicable -> lane gated off, not-applicable accounting | — |
| 5 | net-new-not-applicable | PASS | net-new -> not-applicable | — |
| 6 | gap2-stale-map-correction | PASS | correction against a stale map (parity-port+slug -> net-new) -- no capability path anywhere in the prompt or spine (Gap 2 regression pin) | — |
| 7 | malformed-required-article | PASS | malformed required article (no machine block) -> fresh hard failure; refine retains the prior spine with a typed diagnostic | — |
| 8 | draft-manifest-validation-fail | PASS | draft present but fetch-manifest fails validation -> nothing persisted, unreachable with validation-error reasons, required fresh finalization fails | — |
| 9 | refine-no-complete-decision-exit5 | PASS | finalized refine with no complete decision -> no dispatch, prior spine byte-identical, exit 5 | — |
| 10 | refine-mapped-required | PASS | mapped required refine -> projection + token contract injected, contextual pairs credited | — |
| 11 | refine-not-applicable | PASS | not-applicable refine -> no capability input/accounting use | — |
| 12 | invalid-capability-token-fresh-and-refine | PASS | invalid capability token / operator-added platform provenance -> fresh hard-fails and refine retains prior spine | — |
| 13 | persisted-draft-resolves-same-run | PASS | persisted draft returns fresh shard entry and resolves in the same run | — |
| 14 | refine-reference-correction-a-to-b | PASS | required parity reference A->B correction with retained slug/hash(A) -> old article absent from prompt/accounting, mismatch notice, new research associates slug/hash(B) | — |
| 15 | required-correction-null-reference-halt | PASS | required correction with retained slug/hash(A) but null new reference -> completeness halt before shard mutation or fetch | — |
| 16 | enhancement-no-valid-token-fresh | PASS | required enhancement + mapped article + resolver output with no valid capability token -> CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED, no fresh spine persisted | — |
| 17 | refine-unchanged-undecided-exit5 | PASS | unchanged-context undecided direct refine -> exit 5 rather than REFINE_NOOP | — |
| 18 | refine-draft-promotion-demotion-lifecycle | PASS | direct refine after draft promotion/demotion -> lifecycle fingerprint changes, clearing the marker or entering fallback respectively | — |
| 19 | historical-draft-article-one-lifecycle | PASS | the restored historical status:draft article -> pending-review marker and notices, never silently reviewed, byte-identical treatment to a remote-built draft | — |
