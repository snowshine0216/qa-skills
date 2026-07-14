# Item 002 Quiz — Mechanical spine-completeness contract

**Merge:** PR #327 → squash `660b0fe5` (v0.15.33.1) into `autodev/parity-recall-fix-feature`.

## Change report

Item 002 gives `validateSpineShape` (`skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs`) real teeth so a
silently-skipped contract source or an unaccounted taxonomy axis becomes a validation error instead of an
invisible recall gap — the exact BCIN-8337 failure the source plan cites. The new pure logic lives in a sibling
module, `spineCompletenessContract.mjs` (per RD-Q1, keeping `runPhase2_5.mjs` under the 200-line rule while
`validateSpineShape` stays exported from `runPhase2_5.mjs` so `refine.mjs:515`'s import path doesn't move). Two
new spine blocks are added: `taxonomy_dispositions[]` (every one of the six `TAXONOMY_AXES` — data-type,
object-type, structure-permutation, render-mode, settings-persistence, platform-leg — must be either mechanically
covered or carry a resolver-authored `not-applicable`/`deferred` disposition + reason) and `source_accounting[]`
(one entry per `CONTRACT_SOURCES` — `capability_matrix`, `sibling_plans`, `taxonomy_backstop` — mechanically
derived by `deriveSourceAccounting`, never resolver-authored). A third addition, the parity evidence gate, emits
a `SPINE_PARITY_EVIDENCE_MISSING` signal when a `parity-port` feature consumed no capability-matrix evidence;
it's a warning if `spine.unconfirmed` is non-empty (RD-Q6), an error otherwise. All v2 enforcement is gated on a
new `spine_contract_version = 2` stamp so pre-002 spines are grandfathered with a `SPINE_CONTRACT_PRE_002`
warning rather than a hard-fail (ADR 0020). Three P0 fix-round issues were caught and fixed post-ship-review: the
v2 validation context was only built on the fresh-authoring branch while the gate keys off the persisted stamp
(P0-A); platform token segments were leaking into every axis's coverage pool instead of only `platform-leg`
(P0-B); and `--refine` was stripping the v2 fields and discarding warnings entirely (P0-C).

## Intuition

The mental model is "mechanical > prompt-hoped," carried forward from item 001's round-4 lesson: the sonnet
resolver was proven to skip a contract instruction (per-axis expansion emitted `axes:null` until it was made a
mechanical post-pass). Trusting the resolver to *remember* to record that a source was empty or a taxonomy axis
was uncovered is exactly the failure mode that let BCIN-8337 ship a thin spine silently — the sibling miner never
ran, no source recorded it, and shape-validation passed anyway. Item 002's fix is "belt and suspenders": the
orchestrator *always* mechanically attaches a correct `source_accounting`/coverage computation (derivation), and
`validateSpineShape` *requires* the block to be present and well-formed (validator enforcement) — so no code
path (refine, a future phase, a hand-edit) can silently drop it and still pass. The "spine-completeness contract"
guarantees that every contract source has an honest, structurally-required outcome and every taxonomy axis is
either provably covered or explicitly disposed — a gap can be *named* (via `not-applicable`/`deferred` + reason,
or `unconfirmed[]` for the parity gate) but never *hidden*. Item 002 must land before item 003 (pipeline
inversion) because item 003 introduces new validators (budget defanging, lens-demotion removal, the 5a pair-list
cap) whose enforcement is only meaningful if the underlying spine data those validators consume is itself
mechanically trustworthy — per the spec's Non-goals: "Item 002 landing FIRST is what gives Item 003's validators
teeth."

## Comprehension questions

1. Why is `source_accounting[]` mechanically **derived** by the orchestrator (`deriveSourceAccounting`) rather
   than authored by the `qa-spine-resolver` agent, even though the resolver has full context on what sources it
   consulted?
2. Why does the parity evidence gate (`SPINE_PARITY_EVIDENCE_MISSING`) degrade to a warning instead of hard-failing
   when `spine.unconfirmed` is non-empty — and why is that different from item 001's G4 `HALT_ROUTING_UNCONFIRMED`?
3. Why is v2 enforcement gated on `spine_contract_version >= 2` instead of simply hard-failing every spine that's
   missing `taxonomy_dispositions`/`source_accounting`? What would break if grandfathering didn't exist?
4. RD-Q5 keys `freshAuthoring` (when the v2 stamp is applied) on `!wasFinalized`, not on "did the resolver-dispatch
   branch run." Why does keying on the dispatch sub-branch fail to cover the dominant `--resume` flow?
5. The spec's H-lane and constraints call the new checks "additive-only." What concretely does that guarantee for
   existing consumers of `validateSpineShape`'s return value (e.g. `runPhase2_5.mjs:112`, `refine.mjs:515`), and
   why was the `{ ok, errors }` shape extended with `warnings[]` instead of overloading `errors`?
6. What was the P0-B bug in `buildValuePool`, and why does it matter that platform token segments are folded into
   a *separate* pool (`buildPlatformLegPool`) rather than the shared dimension-value pool used for every axis?

## Answer key

1. **Mechanical derivation, not resolver authorship.** Per OQ-1/RD-Q7 in `docs/2026-07-13-parity-recall-fix/items/002-spec.md`,
   every input `deriveSourceAccounting` needs is already held by the orchestrator (`context/sibling_plans_<KEY>/_fetch.json`,
   `resolveCapabilityMatrixPaths` + parsed stanzas, the taxonomy reference file) — so deriving it removes the
   exact prompt-hope that failed on BCIN-8337 (a source the resolver "should" record is the one it silently
   skipped). The resolver contract (`.github/agents/qa-spine-resolver.agent.md`, mirrored byte-identically to
   `.claude/agents/`) explicitly tells the resolver NOT to author `source_accounting` or coverage; only the
   semantic disposition *reasons* for genuinely-uncovered taxonomy axes are resolver-authored, and even those
   can't mask a gap because coverage is computed independently.

2. **Warning-plus-required-rows, per source-plan Item 2.2 (kept verbatim).** `SPINE_PARITY_EVIDENCE_MISSING`
   never `process.exit`s; RD-Q6 in `002-spec.md` pins that ANY non-empty `spine.unconfirmed` (the existing
   `SPINE_DISPOSITION_KEYS` array, not a new field) downgrades it from error to warning — a documented gap is
   acceptable, an undocumented one is the silent-skip failure item 002 exists to kill. It's distinct from item
   001's G4 `HALT_ROUTING_UNCONFIRMED` (exit 5) because that halt fires BEFORE resolver dispatch, while the
   parity gate fires AFTER, at the `validateSpineShape` call site (`runPhase2_5.mjs:112`) — a validation-time
   check on the resolver's output, not a pre-dispatch abort.

3. **Grandfathering via `spine_contract_version`.** ADR 0020 (`docs/adr/0020-spine-contract-version-stamp-and-grandfathering.md`)
   records that hard-failing every spine missing the v2 blocks would break every existing run's `--refine`/resume
   path (OQ-5, rejected alternative). `criterion 12` of `002-spec.md` requires that a spine with no
   `spine_contract_version` returns a `SPINE_CONTRACT_PRE_002` warning instead, mirroring item 001's pattern of
   degrading a halt to a warning on refine re-entry into an already-finalized plan (`runPhase2_5.mjs:60-66`).
   Without grandfathering, `refine.mjs:515`'s `if (!validateSpineShape(sanitized).ok) return {stale}` would start
   marking every pre-002 spine stale on the very next refine call — criterion 13's regression test exists
   specifically to pin that this doesn't happen.

4. **The dominant flow reloads, it doesn't dispatch.** RD-Q5 in `002-spec.md` notes that under
   `SPAWN_BRIDGE=orchestrator`, the normal flow is dispatch → `OrchestratorSpawnSignal` → `--resume`, and on
   resume `runPhase2_5` re-enters from the top and LOADS the resolver's just-written spine via
   `loadExistingSpineOrThrow` (`:90`) — so the `if (!spine)` dispatch sub-branch does NOT run on that pass.
   Keying the stamp on "did dispatch run" would miss the dominant `--resume` path entirely. `!wasFinalized`
   correctly covers both a first run and a `--resume` (both should stamp v2), while only a
   `wasFinalized && rerunRequested` re-entry into an already-finalized plan is excluded (that loaded spine is a
   genuinely pre-002 one and must be grandfathered, not re-stamped).

5. **Additive-only means existing `.ok`/`.errors` consumers are unaffected.** Per the spec's Repo Conventions
   ("Additive-only validators"), `runPhase2_5.mjs:112`, `refine.mjs:515`, and `validateSpineShape.test.mjs` all
   read `.ok`/`.errors` and none of them break — the new checks are gated on `spine_contract_version >= 2` so
   pre-002 behavior is byte-preserved, and existing checks (the `;`-in-value lint, `SPINE_DISPOSITION_KEYS`
   reason enforcement) stay intact with their tests green. `warnings[]` was added as a new array rather than
   folded into `errors` because a warning must NOT flip `ok` to `false` (e.g. `SPINE_CONTRACT_PRE_002`, or
   `SPINE_PARITY_EVIDENCE_MISSING` when `unconfirmed[]` is present) — overloading `errors` would conflate
   "validation failed" with "validation succeeded but there's something to know," breaking the exact semantic the
   parity gate and grandfathering both depend on.

6. **P0-B: platform tokens were credited to every axis, not just `platform-leg`.** Per `002-notes.md`'s fix-round
   log, `buildValuePool` originally poured the `-`-split segments of `platform_matrix[].token` (e.g.
   `{token:"Library-Metric"}`) into the shared flat pool used for coverage of EVERY taxonomy axis — so a bare
   platform token could vacuously credit `object-type` coverage (since normalized "metric" happens to be a real
   `object-type` value) with zero actual object-type dimensions present. The fix splits this into
   `buildValuePool` (dimension values only, used for every axis) and a separate `buildPlatformLegPool` (token
   segments, folded in ONLY for the `platform-leg` axis) — preserving RD-Q2's intent (platform legs live in
   `platform_matrix`, not `dimensions`, so they need their own pool to cover `platform-leg`) without letting that
   same pool falsely satisfy unrelated axes.
