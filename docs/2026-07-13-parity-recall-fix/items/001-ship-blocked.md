# Item 001 — ship step-9 verdict BREAKS — findings routed to fix round 1

Source: /ship steps 8+9 (pre-landing code review + silent-failure hunter + adversarial review), 2026-07-13.
Orchestrator triage: fix 1–9 now; mitigate+record 10 (pre-existing).

## Blockers

1. **routingHalt.mjs:5 — parity-signal regex substring bug.** Bare `port` alternative matches inside
   `report`/`export`/`support`; in a Report-Editor QA tool nearly all evidence text trips
   `hasParitySignal` → spurious `HALT_ROUTING_UNCONFIRMED` (exit 5) for ordinary T3 features.
   Fix: word-bounded/specific tokens; add tests with "Report Editor", "export", "support" prose that
   must NOT match, and genuine parity prose ("parity with Developer", "legacy Web port") that must.
2. **siblingPlanFetch.mjs:50 — sibling lane is dead code against the real index.** `listChildren`
   is single-level; the 0_Feature index's direct children are month folders (no `lastModified`
   field → newest-first sort is a no-op); actual "F#####:" QA-plan pages live one level deeper
   (live-verified via installed confluence-cli). Production outcome would always be `empty`.
   Fix: two-level traversal (index → month folders → plan pages; or CLI `-r --max-depth 2` if
   supported), newest-first via month-folder name descending then page order, then matchTerms
   filter + cap 5. Tests: nested fixture, missing lastModified, month-name ordering.
3. **spineResolverInputs.mjs:72-74 — `readOptional` silent-null now feeds the G4 gate.** Transient
   read failure of jira/design evidence silently drops parity keywords → genuine parity feature
   proceeds unhalted (the exact class G4 exists to catch). Fix: ENOENT stays silent (expected);
   any other error logs a loud "degraded, not silent" warning like `readParityMapEntry`. Test.
4. **Sanitizer scope gap — `platform_matrix[].token` unsanitized.** Operator-override-added tokens
   containing `;` corrupt the `Applies to:` grammar — same byte-pinned-grammar bug class this item
   closes for dimension values. Fix: sanitize tokens in BOTH the phase-2.5 leg and the --refine
   re-resolution leg. Test with a `;`-bearing override token.

## Important (same round)

5. **No timeout on confluence spawnSync calls** (siblingPlanFetch.mjs `listChildren`/`exportPage`).
   Corp-proxy hangs are a documented pattern; a hang never reaches the catch. Fix: `timeout: 60_000`
   per call; timeout/ETIMEDOUT → outcome `unreachable` with reason. Test.
6. **Partial export failures unrecorded.** Manifest records successes only; `{outcome:'used',
   count:2}` after 3 of 5 exports fail is unrecorded degradation. Fix: manifest carries
   `selected`, `exported`, `failed[]` (page ids + reason). Test the partial case.
7. **Manifest write itself can throw into the caller's catch** → no manifest at all (downstream
   can't distinguish "no siblings" from "fetch infra broken"). Fix: internal try/catch around
   mkdir/write so `fetchSiblingPlans` never throws AND still warns loudly on manifest-write
   failure. Test writeManifest-failure → no throw.
8. **--refine leg re-halts finalized plans + exit 5 undocumented.** `return_to_phase='phase2_5'`
   bypasses the completeness short-circuit, so a previously-finalized T3 plan HALTs on refine.
   Fix: skip the G4 halt (loud warning instead) when re-entering via refine with a finalized plan;
   document exit code 5 + manual-resume handshake in skills/qa-plan-orchestrator/SKILL.md next to
   HALT_UX_PREFLIGHT. Test the refine-leg bypass.
9. **fetchSiblingPlans not idempotent across --resume cycles.** Fix: skip re-fetch when the
   manifest file already exists (env `FQPO_FORCE_SIBLING_FETCH=1` overrides). Test.

## Mitigate + record (pre-existing, not introduced by this diff)

10. **parity-map.json read-modify-write race across concurrent orchestrator runs**
    (runPhase.mjs `persistFeatureTypeResolution`). Mitigation in this round: re-read the file
    immediately before writing, upsert into the fresh map, write via temp-file + atomic rename.
    Residual (true cross-process locking) recorded as a named follow-up in 001-notes.md — NOT
    fixed here (scope).
