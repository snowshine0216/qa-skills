# Plan: Parity capability-matrix lane — close the six spec-vs-implementation gaps

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task.
> Steps use checkbox (`- [ ]`) syntax for tracking.

Status: v5 APPROVED, IN FLIGHT. **Items 1+2 are implemented** on `feat/parity-capability-gaps-v5`
(worktree `../qa-skills-parity-v5`) and open as
[PR #345](https://github.com/xuyin_mstr/qa-skills/pull/345) — sharded lock-free parity map,
ask-once two-field decision model. Items 3–7 remain.

**The body below was reconciled to the v5 delta on 2026-07-16** — the v4 machinery the grilling cut
(Ed25519 receipt signing / key registry, the durable evidence bundle, `verifyPersistedCapabilityDraft`,
`withFileLock`, `FQPO_PARITY_MAP_PATH`, the monolithic `parity-map.json`) now appears **only** in
prohibitive or historical context. If you find any of it written as live design, that is a
regression: the delta block and the shipped code are authoritative, and the step is wrong.
Trigger: operator review of `docs/superpowers/specs/2026-07-13-parity-capability-matrix-recall-fix-plan.md`
vs the shipped implementation (PR #326 v0.15.33.0 + follow-ups) found six gaps, four P1.
All six were re-verified against the working tree on 2026-07-16 before v1 of this plan.
v2 incorporated the operator's nine design corrections to v1. v3 incorporated the first
2026-07-16 adversarial review. v4 closed the second P0/P1 pass with executable response-only worker
isolation, durable signed evidence bindings, all-role fusion guards, bounded per-hop HTTP, and a
production-entry-point live canary. **v5 incorporates the 2026-07-16 grilling session** (recorded in
[ADR 0025](../../adr/0025-ask-once-feature-decisions-and-capability-applicability.md)): it cuts the
cross-feature cryptographic evidence store, shards the parity map lock-free, converges the draft
lifecycle, and corrects Item 3's re-home premise — see the delta block below.

## v5 grilling revisions (2026-07-16) — supersede the v4 body where they conflict

These decisions were reached in a `/grill-with-docs` session and are authoritative over any
conflicting v4 text below. They are recorded in [ADR 0025](../../adr/0025-ask-once-feature-decisions-and-capability-applicability.md).

1. **Delete T2 as well as T3 (Item 1).** No inference of any kind — not the keyword heuristic *and
   not* the typed-Jira-parity-link path. Decisions come only from the operator declaration channel
   or the persisted parity-map shard. The plan and ADR 0025 **explicitly accept the ~100% first-run
   halt rate** for un-mapped features as the signed-off cost; ask-once amortizes it.
2. **Remote evidence is ephemeral — per-run fetch + validate (Item 5).** DELETE the whole
   cryptographic cross-feature evidence store: Ed25519 receipt signing,
   `capability-receipt-public-keys.json`, key rotation, the content-addressed durable bundle under
   `knowledge/evidence/`, `verifyPersistedCapabilityDraft`, and the `capability_evidence_manifest_hash`
   / `capability_evidence_key_id` / `capability_content_hash` map fields. Receipts remain **run-local
   audit only**. Struck: the Global-constraints bullet on Ed25519-signed receipts / public-key
   registry, and **Design revision 30** (durable evidence binding) in full.
   KEEP: SSRF-guarded `capabilityHttpFetch.mjs`, receipt-grounded stanza sources, and the inline
   `## Evidence bindings` value spans (revision 31 — now validated once at build time, not re-verified).
   **Revisions 16 and 27 STAND** (an earlier draft of this delta struck them; that was wrong).
   Neither contains any signing language: 16 is orchestrator-owned fetch/receipt authorship and 27 is
   receipt-grounded stanza sources — both are exactly what the KEEP list above preserves and what
   ADR 0025 §4 retains. Only their signature-dependent *consumers* die with the crypto layer.
3. **One draft lifecycle (Items 3+5).** Remote-built and local drafts converge: an unreviewed
   `status: draft` article consumed for enumeration, every derived row stamped
   `evidence_status: draft-pending-review`, trusted **only** by operator promotion. DELETE the
   remote/local frontmatter distinction and revision 5.4's "never downgrade to local" rule.
   `## Evidence bindings` spans stay inline for human review.
4. **Flagship article stays `draft`; add a named promote step (Item 7).** `capability-matrix-advanced-sort.md`
   ships `status: draft`; Item 7 close-out MUST explicitly remind the operator to promote it via
   `capability-draft-admin.mjs promote` once the `capability-article` suite (Item 6.2) is green.
5. **`feature_type` is descriptive; `capability_applicability` decides (Item 4 / docs).** Nothing
   branches on `feature_type` behaviorally after this plan; keep it a three-value enum for provenance
   + back-testing — do not collapse it to a boolean. Recorded in CONTEXT.md.
6. **Shard the parity map, lock-free (Item 1 + Item 6).** Storage becomes per-feature shards
   `references/parity-map/<KEY>.json` (injectable `FQPO_PARITY_MAP_DIR`, replacing
   `FQPO_PARITY_MAP_PATH`). DELETE `lib/file-lock.mjs` / `withFileLock` and every lock/concurrency
   test (1.5, 5.1's concurrent-writer cases, 6.3 scenario 21). KEEP: `writeJsonAtomic` per shard
   (atomic rename), the single fail-closed schema-validating store boundary, and `readAllParityShards`
   for back-testing/whole-map reads. **Hard-migrate** the 2 existing monolith entries into shards and
   **delete `references/parity-map.json`** (no compat reader). Benchmarks assert shard-**dir**
   byte-identity; the integration runner refuses to start if the resolved dir equals the committed one.
   Same-shard concurrency safety is explicitly deferred.
   **Consequence for Item 5's slug lifecycle (not covered by "lock-free by construction"):** shards
   make *per-feature decision* writes parallel-safe, but the shared-slug lifecycle is inherently
   **cross-shard** — `removeCapabilityAssociationIfUnreferenced` counts remaining users of a slug by
   scanning every shard, so demote-vs-associate is a read-then-delete TOCTOU that no per-shard atomic
   write protects. With `withFileLock` cut there is no per-slug lock to reach for. **Deferred, same
   shape as same-shard concurrency:** demote is an operator-run CLI, never a pipeline step, so the
   race needs two humans (or a human and a live run) touching one slug in the same instant. Item 5
   DELETES every per-slug-lock / lock-order requirement and test; the residual failure mode (an
   article deleted just as another feature associates it) is documented, and the fix if ever observed
   is a lock reintroduced at the single store boundary.
7. **Item 3.2 re-home is unnecessary — verify-then-discard.** The three per-feature narratives
   already exist as clean standalone articles (`...-BCIN-8729.md` covers 8729+8038;
   `...-BCIN-8337.md` covers 8337). Do **not** create a re-home file and do **not** hand-split the
   fused prose. Instead: diff the fused article's 8729/8038/8337 sections against the two standalone
   articles, port any unique delta into the relevant standalone, then overwrite
   `capability-matrix-advanced-sort.md` with the clean single-feature version (machine block,
   `middle` removed → `values: top | bottom`, `status: draft`), discarding the redundant fused
   narrative. Open questions Q1 (re-home slug) and Q2 (`middle`) are resolved by this. Note: the fused
   file is currently `status: reviewed` — that flip is *how* it bypassed review (recorded in ADR 0025).
   Follow-up (out of scope here): `grid-metric-position: top|middle|bottom` vs `axes: rows|columns`
   may be a mis-model (8337 is column-axis vs row-axis sorting) — flag, do not re-derive.

**Goal:** replace evidence-tier feature-type routing with an ask-once, disk-persisted
two-field decision model (`feature_type` + `capability_applicability`); make capability
evidence follow the decided applicability; restore the capability article's trust boundary;
make capability crediting prove actual consumption (id + value subset, not token presence);
make the remote-fallback lane real, manifested, collision-safe, and canary-tested; and add
three benchmark suites — none of which may touch the committed parity map.

**Architecture:** every fix follows the repo's existing split — agents synthesize only from
orchestrator-captured inputs; the orchestrator executes remote fetch adapters, records receipts,
validates, reconciles the final spine, and persists deterministically. The decision model has
NO inference: a complete decision exists on disk, in the operator declaration, or in a complete
legacy-task self-heal record, otherwise the run halts before dispatch. One shared finalization
pipeline is used by fresh phase 2.5 and refine so decision, provenance, accounting, overrides,
and persisted bytes cannot drift between legs.

**Tech stack:** Node 22 ESM, vitest, pure functions in `scripts/lib/`, offline deterministic
benchmarks per the `benchmarks/sibling-retrieval` pattern; one env-gated live canary.

## Global constraints

- `feature_type` enum: exactly `parity-port | enhancement | net-new`.
- `capability_applicability` enum: exactly `required | not-applicable | unconfirmed`;
  a run may proceed only on `required | not-applicable`.
- A capability association is valid only for the normalized legacy-reference identity it was built
  from. `capability_reference_hash` binds slug→reference; a required correction to a different
  reference makes the retained old slug inert until new research associates a matching hash.
- `capability_reference_hash`, when present, is exactly a lowercase 64-hex SHA-256. A required
  decision is complete through a mapped article only when that association matches the decided
  reference; a stale/malformed association never substitutes for a non-empty new reference.
- No finalized/refine exception to the decision gate: if self-heal cannot produce a complete,
  valid two-field answer, the run keeps the prior spine and halts before resolver dispatch.
- **No evidence-tier routing.** ADR 0014's T0–T3 reliability tiers are superseded: decisions
  come only from the operator declaration channel or the persisted parity map. No keyword
  heuristics, no typed-Jira-link inference, ever.
- `Iterates:` grammar byte-pinned (ADR 0018): no `;` in dimension ids/values; article values `|`-separated.
- Resolver never authors `source_accounting` / `spine_contract_version` / parity-map shards /
  anything under `knowledge/` (ADR 0020 RD-Q1, extended by Item 5).
- `upsertParityMap` merge semantics preserved (ADR 0019): additive fields never dropped on upsert.
- Parity-map storage is per-feature shards at `references/parity-map/<KEY>.json`, injectable
  (`FQPO_PARITY_MAP_DIR`), and every production read/write goes through one store module. Each shard
  write is a `writeJsonAtomic` read-modify-write; there is no lock (different features write
  different files). Malformed JSON, invalid shard shape, and invalid existing entries **fail closed**
  (never replaced or normalized into a fresh document).
- Benchmarks and tests never read or write the committed `references/parity-map/` shard dir; every
  suite asserts the dir is byte-identical before and after.
- Golden fixtures (`goldens/BCIN-8337.xmind`) are never inputs to any authored article,
  fixture, or expected-facts manifest (spec Assumption 1).
- Degrade-not-crash at I/O edges with loud warnings — but validation of *fresh* authored
  artifacts and corruption of *persisted operator answers* hard-fail.
- Capability and sibling provenance/accounting are computed only after operator overrides,
  sanitation, per-axis expansion, and capability-value reconciliation; the validated object is
  byte-for-byte the object persisted. Refine retains the last valid spine on any fresh failure.
- Remote artifacts are untrusted data. Only orchestrator-owned fetch receipts may ground a draft;
  receipts include argv, exit code, resolved URLs, timestamps, artifact paths, and SHA-256 hashes.
  Receipts are **run-local audit only** — they are written, consumed, and validated inside one run
  and are never a cross-run/cross-feature trust store (delta 2).
- Both capability-draft synthesis and spine resolution use named **response-only agents with zero
  tools**. Trusted parent code reads/bounds inputs, renders them inline, captures the returned text,
  and materializes output files. The untrusted worker cannot run Bash, inspect environment, read or
  mutate receipts/maps/articles, or choose an output path. **This tool-lessness — not a signature —
  is the receipt trust anchor**: the only agent in reach cannot write files, so it cannot forge a
  receipt (ADR 0025 §4). Receipt authenticity needs no signing because nothing durable is bound to it.
- Every offline benchmark is a Jenkins commit gate; adding an npm script without Jenkins wiring
  does not satisfy this plan.
- FP style per CLAUDE.md: pure functions, no mutation, files < 200 lines ideal, TDD.

## Design revisions (operator + adversarial reviews, 2026-07-16)

1. **Two-field decision model.** `feature_type` describes what kind of product change this
   is; `capability_applicability` decides whether legacy KB/community/producthelp research
   must run. Defaults: `parity-port → required`; `enhancement → required` unless explicitly
   disproved; `net-new → not-applicable`; ambiguous → `unconfirmed` + halt. **Routing per
   ADR 0014 is reverted entirely** — no tiers, no inference; prompt the operator directly
   when no answer is on disk.
2. **Unreviewed remote drafts must be operator-visible.** A consumed draft article is
   surfaced in the plan's Assumptions and the phase-7 summary with its `status: draft`
   pending-review state and explicit demote instructions.
3. **Citation tokens must prove consumption in context** — dimension id equals the stanza id
   or a valid per-axis expansion, emitted values are a non-empty subset of stanza values,
   platform provenance maps onto the platform stanza; consumed **stanza/value pairs** are
   returned, not bare stanza ids. (v1's slug+stanza-id check was spoofable by an unrelated
   dimension carrying a copied token.)
4. **Parity-map write safety is IN scope.** ~~Lock around read-modify-write~~ (struck by delta 6 —
   per-feature shards remove the shared write hotspot); fail closed on
   malformed existing JSON (v1 inherited a clobber-to-fresh-base on parse error, which can
   erase every persisted answer and silently break "ask once").
5. **Injectable parity-map dir.** `FQPO_PARITY_MAP_DIR` consumed by both read and persist
   sides; benchmarks use temp shard dirs and assert the committed dir untouched.
6. **Fallback slug integrity.** `parity-port` with a null legacy reference cannot derive a
   slug: require a non-empty reference when applicability is `required` and no mapped
   article exists; collision-safe slugs (name + short hash); never overwrite an existing
   article unless identity/provenance match; defined recovery for "article written, map
   update failed".
7. **Remote fetching genuinely exercised.** Exact commands in the agent contract
   (`node skills/tavily-search/scripts/search.mjs "<query>"` etc.), a machine-checkable
   source-fetch manifest, and one env-gated live canary; the recorded offline benchmark
   remains the commit gate.
8. **Independent expected-facts corpus** for the capability-article suite — a separately
   reviewed source-fact manifest, never derived from the article or golden.
9. **Item 3 ordering.** ~~Re-home the fused article content BEFORE overwriting it~~ — **the re-home
   is STRUCK by delta 7** (the standalone per-feature articles already are the copy, so there is
   nothing to save before overwriting). What survives: read
   historical versions explicitly from the named commits; no shell redirection for rewrites.
10. **No undecided refine escape.** Finalized re-entry may self-heal only from a complete valid
    task answer; otherwise it retains the prior spine and halts. `unconfirmed` never dispatches.
11. ~~**Owner-safe locking.**~~ **STRUCK by delta 6** — `lib/file-lock.mjs` / `withFileLock` are not
    built. Shards are parallel-safe by construction; same-shard and shared-slug concurrency are
    explicitly deferred (delta 6).
12. **Single schema-validating shard store.** Reads and all partial updates use
    `readParityShard` / `readAllParityShards` / `updateParityShard`; a malformed shard, invalid
    entry, or unexpected shape hard-fails before any write.
13. **One final-spine pipeline.** Fresh and refine both call the same merge → sanitize → reconcile
    → provenance → accounting → validate transform on the full spine, including platform overrides.
14. **Fresh map state after draft association.** Draft persistence returns the updated map entry;
    callers never resolve a newly associated article through a pre-write `mapEntry` snapshot.
15. **All fuse paths guarded.** Capability-tagged articles are excluded in the central merge-target
    selector and refused again by fused-write code, covering compile/fuse as well as promote.
16. **Orchestrator-owned remote proof.** The orchestrator, not the resolver, executes exact
    Confluence/Tavily/HTTP argv adapters and authors receipts/manifests. Draft validation reads and
    hashes the captured bytes; agent-authored manifests are rejected.
17. **Draft trust is deterministic.** Persisted remote articles are serialized with
    `status: draft` regardless of agent frontmatter. Pending-review state is injected and validated
    in Phase 4a/4b output, final summary, Teams, and Feishu, and logged immediately in phase 2.5.
18. **Sanitized capability input.** The resolver receives an orchestrator-rendered projection of
    post-unconfirmed-subtraction stanzas, never the raw machine block. Final reconciliation removes
    or rejects values outside those stanzas before provenance/accounting.
19. **Diagnostic parsing.** Existing mapped articles return typed parse diagnoses; malformed or
    absent machine blocks cannot collapse to a silent empty stanza list.
20. **True commit gates.** The three new suites are wired explicitly into `Jenkinsfile`; the phase
    2.5 suite covers fresh, resume, and refine, and existing tests stop reading the committed map.
21. **TDD order restored.** Every source/article/contract edit is preceded by a failing test or
    fixture assertion, including trust-boundary re-homing, prompt text, summary/card surfacing,
    merge guards, and negative harness-integrity cases.
22. **Reference-bound associations.** Additive merge semantics may retain an old capability slug,
    but consumption requires its `capability_reference_hash` to match the decided normalized
    reference. Decision persistence preserves the old binding across reference correction; draft
    association atomically writes the new slug + matching hash.
23. **Completeness uses only usable associations.** A `required` answer with no non-empty reference
    may rely on a mapped article only when `capabilityAssociationMatchesDecision` validates its
    slug/reference binding; correction against a stale binding halts before mutating the map.
24. **Required means consumed.** Final validation gates on `capability_applicability`, not feature
    type. Both parity ports and enhancements marked `required` must prove at least one contextual
    consumed pair; `empty`/`unreachable` cannot finalize.
25. **Refine lifecycle precedes no-op.** Direct refine resolves the decision, article status/hash,
    association, and receipt generation before deciding `REFINE_NOOP`; promotion, demotion, or an
    undecided legacy run can never be hidden by the old evidence hash.
26. **Safe shared-draft lifecycle.** ~~Slug operations use a per-slug lock~~ (struck by delta 6 — no
    lock module exists) plus a shard-atomic association transform. Demotion deletes an article only
    when no shard references the slug. Concurrent association/demotion **is a deferred race**, not a
    solved one: the cross-shard remaining-users scan is a read-then-delete TOCTOU (delta 6).
27. **Receipt-grounded stanza sources.** Every draft stanza cites a typed receipt attempt/artifact
    id whose captured bytes are `ok` and hash-verified. Search-result URLs and free-text source labels
    alone are not evidence; final redirect URLs are recorded and allowlisted.
28. **Fusion guard covers inputs and archives.** Capability-tagged entries are neither targets nor
    source/duplicate inputs in compile, explicit `fuse`, or promote. The final fused-write boundary
    rejects a capability-tagged target **or any capability-tagged `sourcesToArchive` entry**, so a
    forged/stale manifest cannot merge then archive the protected article.
29. **Executable worker isolation.** Do not invent manifest sandbox fields the current outer loop
    cannot enforce. Add a dedicated tool-less capability-draft agent and make the spine resolver
    tool-less too; prompts contain bounded orchestrator-rendered inputs and agents return content
    only. The existing outer loop writes that response to the declared output path.
30. ~~**Durable evidence binding.**~~ **STRUCK IN FULL by delta 2.** Remote evidence is ephemeral:
    per-run fetch + validate, receipts are run-local audit only. No content-addressed bundle, no
    signature, no per-use revalidation, no cross-feature reuse of a vanished run's evidence. The
    operator-review gate — not a hash chain — is what makes a persisted draft trustworthy.
31. **Value-level remote grounding.** A typed artifact id alone is not semantic support. Every
    confirmed remote stanza/value has an `## Evidence bindings` row with an exact bounded assertion
    span from that artifact; the validator proves the span exists and contains the normalized value
    plus a non-stopword concept token derived from the stanza id. Missing/fabricated rows fail.
    Validated **once at build time** (delta 2); the rows then travel inline in the article as the
    human reviewer's spot-check surface, and are never machine re-verified on later reads.

## Context (required)

### The six verified gaps

**Gap 1 (P1) — T0 detection treats ordinary prose as authoritative; T1 accepts corrupt enums.**
`featureTypeRouting.mjs:6` — `ENHANCEMENT_RE = /enhancement/i` is an unanchored substring
test. `readRoutingEvidence` (`spineResolverInputs.mjs:231`) feeds it
`FQPO_FEATURE_TYPE || task.raw_user_request_text || task.user_request_text` — the entire
free-prose user request. Verified consequences: `"not an enhancement"` → decided
`enhancement`; a sentence merely *mentioning* "enhancement" → decided; the canonical strings
`feature_type=parity-port` / `feature_type=net-new` → **not** recognized. T1
(`featureTypeRouting.mjs:55-57`) copies `parityMapEntry.feature_type` verbatim with no enum
check — a corrupt entry `feature_type: "parity-map"` becomes a decided type. A decided-tier
false positive bypasses the G4 halt entirely. Operator direction (v2): **no routing at
all** — decision from declaration or disk, else halt; persist the answer; never re-prompt on
re-run or `--refine`.

**Gap 2 (P1) — A routing correction does not gate stale capability evidence.**
`runPhase2_5.mjs:92` resolves the article from `evidence.parityMapEntry`, not from the final
decision. A correction to a type whose applicability is `not-applicable` still injects the
old capability matrix into the resolver prompt (line 105), still mechanically expands
per-axis dimensions from its stanzas (lines 137-138), and still derives a capability slug
(`spineResolverInputs.mjs:364`). Same stale-map call site in the refine leg at
`refine.mjs:515`. Acknowledged as deferred in ADR 0019.

**Gap 3 (P1) — The checked-in capability article violates its own trust boundary.**
`knowledge/domain/capability-matrix-advanced-sort.md` is a fused three-feature
strategy-knowledge article (BCIN-8729 + BCIN-8038 + BCIN-8337) with run-derived frontmatter.
Git archaeology: the article shipped **clean** in PR #326 (`9efb2e0f`); commit `d65b4497`
(2026-07-15) replaced it with the fused version. Vector: strategy-knowledge `promote`
(auto-run in qa-plan-orchestrator Phase 0, `skills/strategy-knowledge/SKILL.md:126-128`) —
an LLM fuse fires for any same-type draft sharing ≥1 tag, and the article's broad tags make
it a fuse magnet. Commit `2d3b5518` then had to *restore* the machine block the fuse
dropped. Concretely unsound today: `grid-metric-position` carries `middle` in the trusted
machine block (line 69) while `grid-metric-position:middle` is declared unconfirmed
(line 114) — and neither `parseCapabilityMatrixStanzas` (`spineResolverInputs.mjs:85`) nor
`expandPerAxisDimensions` reads `## Unconfirmed`, so `middle` flows into the spine as
confirmed → unsupported coverage.

**Gap 4 (P1) — Capability consumption can be falsely credited.**
`deriveCapabilityAccounting` (`spineCompletenessContract.mjs:160`) reports `used` when
`spineMatchesStanzas` finds any spine dimension whose **id** matches a stanza id — never
checking that the dimension cites or reproduces the article. `object-type` is simultaneously
a taxonomy axis and an article stanza id, so a taxonomy-authored `object-type` dimension
credits the article and vacuously satisfies the parity-evidence gate. (v2 sharpens the fix:
even *token-carrying* dimensions must prove consumption — see Design revision 3.)

**Gap 5 (P2) — Automatic fetching exists only as an agent instruction.**
`.github/agents/qa-spine-resolver.agent.md:43-52` instructs a remote fallback
(confluence → tavily → HTTP) when no local article is provided, without naming a single
concrete command. The deterministic side (`resolveCapabilityMatrixPaths`,
`spineResolverInputs.mjs:214`) only maps slug → file-exists; nothing gives the agent a place
to put a remotely-built matrix, nothing validates it, nothing persists it, nothing
associates the slug, and nothing ever proves a fetch was attempted.

**Gap 6 (P2) — The benchmark cannot see any of this.**
`benchmarks/qa-plan-v2/cases.json` has exactly 14 cases — BCFR-3801 and BCIN-976, phases
3–7 only. Zero decision-model cases, zero capability-article cases, zero phase-2.5
integration cases. Labels must be independent: fixture maps only (never the committed map),
and article expectations scored against an independently reviewed fact corpus.

### Existing machinery this plan builds on (not rebuilt)

- Halt + manual-resume handshake: `routingHalt.mjs`, `runPhase2_5.mjs:58-70`, exit 5.
- Ask-once persistence primitive: `upsertParityMap` (`featureTypeRouting.mjs:80`) +
  `persistFeatureTypeResolution` (`runPhase.mjs:672-681`, currently phase-7-only and
  fail-open on corrupt JSON — Item 1 fixes both properties).
- Consumption-accounting precedent: sibling provenance (`sibling/provenance.mjs`).
- Offline benchmark precedent: `benchmarks/sibling-retrieval/run-eval.mjs`.
- Article structural pin: `scripts/test/capabilityMatrixArticle.test.mjs`.
- Atomic write primitives: `lib/json-io.mjs` (`writeJsonAtomic`, `writeFileAtomic`).
- Remote tooling, verified present: `skills/tavily-search/scripts/search.mjs`,
  `confluence-cli` (global, config at `~/.confluence-cli/config.json`,
  read client `lib/confluence/read-client.mjs`).

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Decision model | Two persisted fields — `feature_type` (what the change is) + `capability_applicability` (must legacy research run) — decided ONLY by operator declaration or parity-map entry; **no inference, no tiers** (supersedes ADR 0014) | Keep T0–T3 evidence tiers with stricter parsing (v1) | **Medium** — contract-level model change; operator-mandated. Scrutinize the applicability defaults row instead. |
| Applicability defaults | `parity-port → required`; `enhancement → required` unless the answer explicitly carries `capability_applicability=not-applicable`; `net-new → not-applicable`; anything unresolvable → `unconfirmed` → halt | Enhancement defaults to `not-applicable` (quieter, but silently skips legacy research — the failure shape this whole plan exists to kill) | Low — one pure function. **Operationally visible**: enhancements now run the capability lane by default. |
| Ask-once gate | ANY feature without a complete decided answer halts before dispatch; one halt message requests type + applicability + reference/disproof together; a bare `required` answer without a mapped article/reference is rejected before persistence; finalized refine has no undecided bypass | Halt only on parity signals (status quo G4) | Low code / operationally visible — one complete-answer handshake per feature; malformed/incomplete operator replies may be rejected without mutating disk. |
| Map write safety | **Per-feature shard files** `references/parity-map/<KEY>.json` — no shared write hotspot, so **no lock**; one schema-validating store guards every shard read-modify-write (`writeJsonAtomic`); corrupt JSON or shape → typed hard failure (delta 6) | Shared monolith + owner-token `O_EXCL` lock (v4's choice — a second concurrency mechanism to build, test, and recover by hand) | Low-medium — a one-time hard migration of the 2 monolith entries with no compat reader; same-shard and shared-slug concurrency are deferred, not solved. |
| Map path | Injectable via `FQPO_PARITY_MAP_DIR`, one resolver function used by BOTH read and persist sides | Hardcoded via `getSkillRoot()` (status quo — benchmarks would mutate the committed shards) | Low |
| Capability-lane gate | Keys off decided `capability_applicability === 'required'`; stale `capability_matrix` slug retained in map (ADR 0019 semantics) but inert when not required | Key off `feature_type === 'parity-port'` (v1 — wrong now that enhancements default to required) | Low |
| Crediting | Contextual citation proof over the **final merged spine**: token `capability:<slug>#<stanza-id>` AND dimension id ∈ {stanza id, per-axis expansions} AND normalized values a non-empty subset of stanza values; platform provenance must map token→stanza value; returns deduped `{stanzaId,dimensionId,values}` pairs; fresh failures hard-fail, refine retains the last valid spine | Token presence only (v1 — spoofable); value-overlap heuristic without tokens | **Medium** — shared fresh/refine finalization contract + resolver behavior change. |
| Fallback slug | `capability-matrix-<kebab(reference)≤40>-<sha256(normalized reference)[0..8]>`; requires non-empty reference (halt asks otherwise); never overwrite an existing article unless identity+provenance match; write order article→map with idempotent re-association recovery | Slug from raw reference truncation (v1 — collision + overwrite risk) | Low |
| Draft trust | **One lifecycle** (delta 3): orchestrator rewrites remote frontmatter to `status: draft`; remote-built and pre-existing local drafts are the same thing — consumed for enumeration, every derived row carries `evidence_status: draft-pending-review`, pending-review state deterministically injected/validated in the plan, summary, Teams, Feishu, and immediate phase-2.5 output; **operator promotion is the only trust gate** | Quarantine drafts until reviewed (recreates the silent-skip failure shape); remote/local frontmatter distinction with a never-downgrade rule (v4 — deleted by delta 3) | Medium — accepted product choice, guarded by unavoidable visibility and exact demotion instructions. |
| Remote-fetch proof | Orchestrator executes exact adapters and writes **run-local** receipts with exit code, effective URLs, timestamps, artifact containment + SHA-256; a named zero-tool response-only agent receives bounded inline bytes and cannot inspect env/files — **tool-lessness is the trust anchor, not a signature**; every stanza cites a typed receipt id validated once at build time; one env-gated live canary calls the production fetch+validation entry point | Durable Ed25519-signed content-addressed evidence bundle (v4 — rejected as over-engineered for a P2 lane whose only forger cannot write files, ADR 0025 §4); agent-authored manifest (self-attestation); prose-only instruction (status quo) | Medium |
| Suite-2 labels | Separately reviewed `source-facts.json` manifest (fact_id, dimension, value, source_snapshot, supporting_excerpt_id, expected_status), runner-checked to ground every fact in a recorded excerpt; article scored against it | Expected stanzas copied from the article (circular — P/R 1.0 while omitting legacy facts) | Low |
| Benchmark shape | Three standalone offline suites under `skills/qa-plan-orchestrator/benchmarks/` + npm `eval:*` scripts; committed-map byte-identity asserted by every runner | Extend qa-plan-v2 `cases.json` | Low |

## Assumptions & open questions (required)

Assumptions:
1. Enhancements defaulting to `required` is accepted operational cost: the halt asks one
   combined question (type + applicability + reference or explicit disproof). A complete valid
   answer is persisted once; incomplete/malformed replies are rejected without persistence.
2. Suite fixtures for capability-article are **recorded** legacy-source snapshots checked
   into the repo (no live network in any commit-gate eval); the live canary is env-gated
   (`TAVILY_API_KEY` + explicit opt-in) and never part of `npm test`.
3. The BCIN-8337 golden remains verification-only; nothing derives from it.
4. `.claude/agents/qa-spine-resolver.agent.md` stays a byte-mirror of `.github/agents/`.
5. Existing finalized plans have their answers in the committed map (phase-7 persist has run
   for them); the rare pre-persistence finalized plan self-heals only when task state contains a
   complete valid answer, otherwise refine retains the prior spine and halts for the operator.

Open questions — **both CLOSED by delta 7; kept for provenance:**
- ~~**Q1 — Re-homing slug**~~ **RESOLVED: there is no re-home.** The three per-feature narratives
  already exist as clean standalone articles (`...-BCIN-8729.md` covers 8729+8038; `...-BCIN-8337.md`
  covers 8337). Item 3 verifies-then-discards the fused prose instead of re-homing it.
- ~~**Q2 — `middle`**~~ **RESOLVED as proposed:** removed from the machine block
  (`values: top | bottom`); the `grid-metric-position:middle` unconfirmed row stays as the honest
  record.

Live follow-up (flagged by delta 7, **out of scope here — do not re-derive**):
`grid-metric-position: top|middle|bottom` vs `axes: rows|columns` may be a mis-model — BCIN-8337 is
column-axis vs row-axis sorting, not metric position. Record it; do not act on it in this plan.

## Steps

Sequencing: Item 1 → Item 2 (decision model gates everything) → Item 3 ∥ Item 4 → Item 5 →
Item 6 (suites 1–2 are the TDD harness; suite 3 last) → Item 7. **Landing units are atomic:**
Items 1+2 ship together so the new decision cannot run with the old evidence gate; Items 3+4+5
ship together so the restored `status:draft` article is never consumable without contextual
crediting and deterministic pending-review controls. Keep item-level commits for reviewability, but
do not merge/deploy an intermediate commit. Each landing unit: worktree branch → TDD → self-test by
spawning the affected subagent role where an agent contract changed → ship via PR (per CLAUDE.md SOP).

---

### Item 1 — Two-field decision model, universal ask-once gate, safe persistence (Gap 1 + revisions 1, 4, 5)

**Files:**
- Rewrite: `skills/qa-plan-orchestrator/scripts/lib/featureTypeRouting.mjs` (decision model; keeps `upsertParityMap` merge semantics)
- Create: `skills/qa-plan-orchestrator/scripts/lib/parityMapStore.mjs` (the only production shard read/update boundary)
- **Migrate + delete:** hard-migrate the 2 existing `references/parity-map.json` entries into
  `references/parity-map/<KEY>.json` shards and **delete the monolith** — no compatibility reader,
  one source of truth (delta 6)
- Rewrite: `skills/qa-plan-orchestrator/scripts/test/referenceFiles.test.mjs` — it currently
  hard-asserts `existsSync(join(REF,'parity-map.json'))` at line 14 and parses it as the
  "ADR 0014 T1 seed shape". Deleting the monolith (1.5) **fails this test**, and it builds the path
  via `join(REF, ...)` so the literal string `references/parity-map.json` never appears in it —
  Item 6's preflight grep provably does **not** find it. Re-point it at the shard dir.
- Modify: `skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs` (`readRoutingEvidence` simplified; shard reads delegated to the store, dir-injected; DELETE `buildKeywordSignal`, `extractTypedJiraLinks`, `readParityEvidenceText` + their tests — routing-inference-only helpers)
- Rewrite: `skills/qa-plan-orchestrator/scripts/lib/routingHalt.mjs` (halt renderers + self-heal; DELETE parity-signal machinery)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs` (decision flow, persist-on-answer)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` (delete local map parsing; delegate
  phase-7 compatibility persistence to `updateParityShard`)
- Modify: `skills/qa-plan-orchestrator/scripts/run.sh:24-25` (usage text)
- Tests: `scripts/test/featureTypeRouting.test.mjs`, `scripts/test/routingHalt.test.mjs`, `scripts/test/runPhase2_5.routingHalt.test.mjs` (rewritten to the new contract)

**Interfaces (later tasks rely on these exact names):**
- `VALID_FEATURE_TYPES = ['parity-port','enhancement','net-new']`,
  `VALID_APPLICABILITY = ['required','not-applicable','unconfirmed']`,
  `defaultApplicability(featureType)`,
  `parseInvocationDeclaration(text)` → `{feature_type, legacy_reference, capability_applicability|null} | null`, throws `T0_DECLARATION_UNPARSEABLE`,
  `resolveFeatureDecision({declaration, mapEntry})` → `{feature_type, legacy_reference, capability_applicability, decided, source, diagnostics}` (pure; never logs),
  `validateDecisionCompleteness({decision, mapEntry})` → `{ok, errors}` (a `required` decision
  needs a non-empty reference or a reference-matching mapped article),
  `capabilityAssociationMatchesDecision(mapEntry, decision)` → boolean (pure; exported from
  `featureTypeRouting.mjs`; true only when the entry's `capability_matrix` slug is bound by a
  `capability_reference_hash` matching the decided normalized `legacy_reference` — this is the
  predicate Items 2/4/5 gate on, so it is declared here once and imported, never re-implemented),
  `resolveParityMapDir(env)` / `shardPathFor(mapDir, featureId)` /
  `readParityShard(mapDir, featureId)` / `readAllParityShards(mapDir)` (whole-map reads for
  back-testing and shared-slug counting) / `updateParityShard(mapDir, featureId, patch)` /
  `persistFeatureDecision(...)` / `associateCapabilityArticle(...)` /
  `removeCapabilityAssociationIfUnreferenced(...)`
  (all in `parityMapStore.mjs`), plus pure `hashCapabilityReference(reference)`.

- [ ] **1.1 Write failing tests for the declaration grammar + decision model**
  (rewrite `featureTypeRouting.test.mjs`):

```js
describe('parseInvocationDeclaration — strict declaration grammar', () => {
  it.each([
    ['parity of Developer Report Editor sorting', { feature_type: 'parity-port', legacy_reference: 'Developer Report Editor sorting', capability_applicability: null }],
    ['parity-port: Developer > Data > Sorting',   { feature_type: 'parity-port', legacy_reference: 'Developer > Data > Sorting', capability_applicability: null }],
    ['parity-port',                               { feature_type: 'parity-port', legacy_reference: null, capability_applicability: null }],
    ['enhancement',                               { feature_type: 'enhancement', legacy_reference: null, capability_applicability: null }],
    ['net-new',                                   { feature_type: 'net-new', legacy_reference: null, capability_applicability: null }],
    ['new feature',                               { feature_type: 'net-new', legacy_reference: null, capability_applicability: null }], // run.sh-documented alias
    ['feature_type=parity-port',                  { feature_type: 'parity-port', legacy_reference: null, capability_applicability: null }],
    ['feature_type=parity-port legacy_reference=Developer Sorting dialog',
                                                  { feature_type: 'parity-port', legacy_reference: 'Developer Sorting dialog', capability_applicability: null }],
    ['feature_type=enhancement capability_applicability=not-applicable',
                                                  { feature_type: 'enhancement', legacy_reference: null, capability_applicability: 'not-applicable' }],
  ])('parses %s', (text, expected) => expect(parseInvocationDeclaration(text)).toEqual(expected))
  it('returns null for an empty/absent channel', () => {
    expect(parseInvocationDeclaration('')).toBeNull()
    expect(parseInvocationDeclaration(undefined)).toBeNull()
  })
  it.each([
    'this is not an enhancement',
    'please review enhancement, parity-map, invocation handling',
    'qa BCIN-9999 with the usual flow',
    'feature_type=parity-map',
    'feature_type=enhancement capability_applicability=maybe',
    'feature_type=parity-port legacy_reference=foo capability_applicability=required trailing',
    'feature_type=enhancement capability_applicability=not-applicable legacy_reference=x',
  ])('throws T0_DECLARATION_UNPARSEABLE for %s', (text) => {
    expect(() => parseInvocationDeclaration(text)).toThrow(/T0_DECLARATION_UNPARSEABLE/)
  })
})

describe('resolveFeatureDecision — declaration or disk, never inference', () => {
  it('decides from a declaration and applies applicability defaults', () => {
    expect(resolveFeatureDecision({ declaration: 'net-new', mapEntry: null })).toMatchObject(
      { feature_type: 'net-new', capability_applicability: 'not-applicable', decided: true, source: 'operator-declaration' })
    expect(resolveFeatureDecision({ declaration: 'enhancement', mapEntry: null }).capability_applicability).toBe('required')
  })
  it('an explicit disproof overrides the enhancement default', () => {
    expect(resolveFeatureDecision({ declaration: 'feature_type=enhancement capability_applicability=not-applicable', mapEntry: null })
      .capability_applicability).toBe('not-applicable')
  })
  it('decides from a valid map entry, honoring stored applicability', () => {
    const r = resolveFeatureDecision({ declaration: '', mapEntry: { feature_type: 'parity-port', legacy_reference: 'x', capability_applicability: 'required' } })
    expect(r).toMatchObject({ decided: true, source: 'parity-map', capability_applicability: 'required' })
  })
  it('a map entry without applicability gets the type default (back-compat with existing entries)', () => {
    expect(resolveFeatureDecision({ declaration: '', mapEntry: { feature_type: 'parity-port', legacy_reference: 'x' } })
      .capability_applicability).toBe('required')
  })
  it.each([
    [{ feature_type: 'parity-map' }],                                            // corrupt type enum
    [{ feature_type: 'enhancement', capability_applicability: 'maybe' }],        // corrupt applicability enum
    [{ feature_type: 'enhancement', capability_applicability: 'unconfirmed' }],  // explicit ambiguity
  ])('a corrupt/ambiguous map entry is undecided (halt), never adopted: %o', (mapEntry) => {
    expect(resolveFeatureDecision({ declaration: '', mapEntry }).decided).toBe(false)
  })
  it('no declaration + no entry → undecided', () => {
    expect(resolveFeatureDecision({ declaration: '', mapEntry: null }).decided).toBe(false)
  })
  it('returns diagnostics without logging for corrupt map entries', () => {
    const warn = vi.spyOn(console, 'warn')
    const r = resolveFeatureDecision({ declaration: '', mapEntry: { feature_type: 'parity-map' } })
    expect(r).toMatchObject({ decided: false, diagnostics: [expect.objectContaining({ code: 'PARITY_MAP_INVALID_FEATURE_TYPE' })] })
    expect(warn).not.toHaveBeenCalled()
  })
})

describe('validateDecisionCompleteness — stale associations never satisfy required', () => {
  it('rejects a required correction with null reference when only slug/hash(A) remains', () => {
    const decision = { feature_type: 'enhancement', capability_applicability: 'required', legacy_reference: null }
    const mapEntry = { legacy_reference: 'A', capability_matrix: 'capability-matrix-a', capability_reference_hash: hashCapabilityReference('A') }
    expect(validateDecisionCompleteness({ decision, mapEntry })).toMatchObject({ ok: false })
  })
  it('accepts a required decision through a matching association or a non-empty new reference', () => { /* both positive cases */ })
})
```

- [ ] **1.2 Run to verify failure** —
  `npx vitest run skills/qa-plan-orchestrator/scripts/test/featureTypeRouting.test.mjs` → FAIL
  (functions don't exist yet; old prose matcher decides).

- [ ] **1.3 Implement the decision model** (rewrite `featureTypeRouting.mjs`; `classifyFeatureType`,
  `buildKeywordSignal` consumption, and all tier constants are deleted). Do **not** use one
  permissive regex for the canonical form: tokenize the reserved fields in fixed order, require
  each reserved field to appear at most once, reject unknown/trailing reserved-field text, and
  treat the `legacy_reference` span as ending immediately before the next reserved field. Friendly
  forms stay fully anchored. All diagnostics are returned as data; this pure module performs no I/O
  or logging. The implementation must satisfy the tests above and the repository purity test.

```js
// Decision model (2026-07-16 plan, supersedes ADR 0014's reliability tiers):
// a feature decision has two fields — feature_type (what kind of product
// change) and capability_applicability (must legacy KB/community/producthelp
// research run). Decisions come ONLY from the operator declaration channel
// (FQPO_FEATURE_TYPE) or the persisted parity-map answer. There is NO
// inference: undecided -> the caller halts and asks, once ever per feature.
export const VALID_FEATURE_TYPES = ['parity-port', 'enhancement', 'net-new']
export const VALID_APPLICABILITY = ['required', 'not-applicable', 'unconfirmed']

export function defaultApplicability(featureType) {
  return featureType === 'net-new' ? 'not-applicable' : 'required'
}

const FRIENDLY_FORMS = [
  { re: /^parity of\s+(.+)$/i,            type: 'parity-port', ref: (m) => m[1].trim() },
  { re: /^parity-port(?:\s*:\s*(.+))?$/i, type: 'parity-port', ref: (m) => (m[1] || '').trim() || null },
  { re: /^enhancement$/i,                 type: 'enhancement', ref: () => null },
  { re: /^net-new$/i,                     type: 'net-new',     ref: () => null },
  { re: /^new feature$/i,                 type: 'net-new',     ref: () => null }, // run.sh-documented alias
]

export function parseInvocationDeclaration(text) {
  const s = String(text || '').trim()
  if (!s) return null
  if (/^feature_type=/i.test(s)) return parseCanonicalFields(s) // strict reserved-field tokenizer; throws on leftovers/order/duplicates
  for (const form of FRIENDLY_FORMS) {
    const m = s.match(form.re)
    if (m) return { feature_type: form.type, legacy_reference: form.ref(m), capability_applicability: null }
  }
  throw unparseable(s)
}

function unparseable(s, extra = '') {
  return new Error(
    `T0_DECLARATION_UNPARSEABLE: "${s}" is not a feature-type declaration${extra ? ` (${extra})` : ''}. ` +
    `Accepted: "parity of <ref>" | "parity-port[: <ref>]" | "enhancement" | "net-new" | "new feature" | ` +
    `"feature_type=<${VALID_FEATURE_TYPES.join('|')}> [legacy_reference=<ref>] [capability_applicability=required|not-applicable]"`,
  )
}

const undecided = (source = 'none', diagnostics = []) => ({
  feature_type: null, legacy_reference: null, capability_applicability: 'unconfirmed',
  decided: false, source, diagnostics,
})

export function resolveFeatureDecision({ declaration, mapEntry } = {}) {
  const declared = parseInvocationDeclaration(declaration) // throws on unparseable non-empty input — never degrades
  if (declared) return finalizeDecision(declared, 'operator-declaration', [])
  const { value, diagnostics } = validateMapEntry(mapEntry)
  if (value) return finalizeDecision(value, 'parity-map', diagnostics)
  return undecided('none', diagnostics)
}

function finalizeDecision(fields, source, diagnostics) {
  const capability_applicability = fields.capability_applicability || defaultApplicability(fields.feature_type)
  if (!['required', 'not-applicable'].includes(capability_applicability)) return undecided(source, diagnostics)
  return { feature_type: fields.feature_type, legacy_reference: fields.legacy_reference ?? null,
    capability_applicability, decided: true, source, diagnostics }
}

function validateMapEntry(entry) {
  if (!entry || !entry.feature_type) return { value: null, diagnostics: [] }
  if (!VALID_FEATURE_TYPES.includes(entry.feature_type)) {
    return { value: null, diagnostics: [{ code: 'PARITY_MAP_INVALID_FEATURE_TYPE', value: entry.feature_type }] }
  }
  if (entry.capability_applicability !== undefined && !VALID_APPLICABILITY.includes(entry.capability_applicability)) {
    return { value: null, diagnostics: [{ code: 'PARITY_MAP_INVALID_APPLICABILITY', value: entry.capability_applicability }] }
  }
  return { value: { feature_type: entry.feature_type, legacy_reference: entry.legacy_reference || null, capability_applicability: entry.capability_applicability || null }, diagnostics: [] }
}
```

  Add a test that imports every pure decision export and proves no console method is called across
  valid, invalid, and undecided cases.

  `upsertParityMap` stays byte-identical (ADR 0019). `matchedInvocationText` deleted (the
  whole channel IS the evidence now — decisions carry `source` instead).

- [ ] **1.4 Run 1.1's tests** → PASS.

- [ ] **1.5 Hard-migrate the monolith to shards** (delta 6) — write the 2 existing
  `references/parity-map.json` entries (BCIN-8171, BCIN-8337) to
  `references/parity-map/<KEY>.json` in the shard schema, then **delete
  `references/parity-map.json`**. No compatibility reader and no dual-read fallback: one source of
  truth. Pin the migration with a test asserting each shard's decision fields equal the monolith's
  historical entry (read from git, not from a live file that this step deletes).

- [ ] **1.6 Failing tests for the shard store** (`scripts/test/parityMapStore.test.mjs`): a shard
  round-trips; a corrupt shard fails closed with bytes unchanged; an unknown/invalid enum in an
  existing shard fails closed; `readAllParityShards` skips non-`.json` names and returns a sorted,
  whole-map view; ENOENT on the dir yields `{features:{}}` while any other readdir fault throws;
  additive unknown fields survive a merge (ADR 0019); the exact committed entry is returned.
  **No lock/concurrency tests** — different features write different files (delta 6).

- [ ] **1.7 Injected, sharded persistence** — in `parityMapStore.mjs` add and use:

```js
// Injectable parity-map DIR (delta 6): the ONLY resolver of shard storage,
// consumed by BOTH the read side (readParityShard) and the persist side
// (phase-2.5/phase-7 decisions, capability-draft association) — benchmarks
// point it at temp dirs; the committed shards are never touched.
export function resolveParityMapDir(env = process.env) {
  return env.FQPO_PARITY_MAP_DIR || join(getSkillRoot(), 'references', 'parity-map')
}
```

  `spineResolverInputs.mjs` no longer parses the map itself. It resolves the dir and delegates
  to `parityMapStore.mjs`. Implement the store TDD-first — **lock-free by construction**:

```js
export async function updateParityShard(mapDir, featureId, patch) {
  const path = shardPathFor(mapDir, featureId)
  const existing = await readParityShard(mapDir, featureId) // fails closed on corruption
  const entry = mergeParityEntry(existing, patch)           // ADR 0019 additive merge
  validateEntry(entry, path)                                // validate the MERGED entry before any write
  await writeJsonAtomic(path, { schema_version: PARITY_SHARD_SCHEMA_VERSION, feature_key: featureId, entry })
  return structuredClone(entry)                             // exact entry committed by this write
}
```

  `readParityShard` distinguishes `ENOENT` (absent feature → `null`) from JSON syntax,
  permission/read faults, and schema corruption; every non-ENOENT fault throws a typed error and
  preserves bytes. An entry is a plain object whose known decision fields satisfy their enums/types.
  `capability_reference_hash`, when present, must match `/^[a-f0-9]{64}$/`; malformed, uppercase,
  truncated, or non-string hashes fail closed. `capability_matrix`, when present, is a safe slug.
  Additive unknown fields remain allowed and preserved for ADR 0019 compatibility. All production
  callers, including phase 7 and draft association, use this store. Tests cover corrupt shard JSON,
  scalar/array entries, invalid existing enums, EACCES, two different features (independent shards),
  same-feature merge, malformed association hashes/slugs, additive-field preservation,
  injected dir, exact returned committed entry, and byte identity on every failure.
  `persistFeatureDecision` is the only decision writer: when a patch changes normalized
  `legacy_reference` while an association exists, it updates the decision fields but preserves the
  association's binding to the **old** reference (backfilling its old hash if absent). It never
  relabels an old slug as evidence for a new reference. Same-reference legacy entries may backfill
  the hash. Tests cover parity-port reference A→B, case/whitespace-only normalization, and legacy
  missing-hash entries.

  `associateCapabilityArticle` is the only association writer. It rereads the current decision from
  the feature's shard and succeeds only if it is still `required` and
  `hashCapabilityReference(current.legacy_reference) === expectedReferenceHash`; otherwise it writes
  nothing and throws `PARITY_MAP_DECISION_CHANGED`. This prevents an A-research worker from binding
  slug/hash(A) after an A→B correction. The caller re-resolves the decision once; a newly
  created but unassociated article may remain for idempotent recovery and is never consumed by that
  feature. Reread-then-write is safe without a lock here because both writers are the *same feature's*
  shard and a feature's phases run sequentially within a run (ADR 0025 §6). `updateParityShard`
  returns the exact committed entry; no API implements write-then-reread-from-disk.

- [ ] **1.8 Halt + decision flow in `runPhase2_5.mjs`** — replace the routing block
  (current lines 44-89):

```js
  const declaration = String(env.FQPO_FEATURE_TYPE || '').trim() // the ONLY declaration channel (run.sh:104-106); free prose never decides
  const mapDir = resolveParityMapDir(env)
  let mapEntry = await readParityShard(mapDir, featureId) // corrupt persisted answers throw; never degrade to unmapped
  let decision = resolveFeatureDecision({ declaration, mapEntry })

  if (!decision.decided && wasFinalized && rerunRequested) {
    decision = selfHealFromTask(task, decision) // pure; returns decided only for a complete valid task answer
  }
  const completeness = validateDecisionCompleteness({ decision, mapEntry })
  if (!decision.decided || !completeness.ok) {
    console.log(renderDecisionHalt({ featureId, diagnostics: [...decision.diagnostics, ...completeness.errors] }))
    process.exit(5)
  }
  if (decision.source === 'operator-declaration' || decision.source === 'task-preserved') {
    mapEntry = await persistFeatureDecision(mapDir, featureId, {
      feature_type: decision.feature_type,
      legacy_reference: decision.legacy_reference,
      capability_applicability: decision.capability_applicability,
    })
  }
  // Completeness was checked BEFORE persistence: required has either a mapped
  // article or a non-empty reference. There is no second reference-only halt.
  const mappedArticle = decision.capability_applicability === 'required'
    ? await resolveCapabilityMatrixPaths({ decision, parityMapEntry: mapEntry }, env)
    : []
```

  `validateDecisionCompleteness` treats `not-applicable` as complete and `required` as complete
  only when `capabilityAssociationMatchesDecision(mapEntry, decision)` is true or
  `legacy_reference` is non-empty. A retained slug with a missing/malformed/mismatched hash does not
  count; correction to `required` with no new reference halts **before** `persistFeatureDecision`, so
  it cannot erase the old reference or strand fallback without a slug seed. The single halt
  message requests all missing fields together and states that only a complete answer is persisted.
  `routingHalt.mjs` shrinks to pure `renderDecisionHalt` + `selfHealFromTask`; self-heal validates
  both enums, applies the historical type default only when applicability is absent, requires the
  same reference/article completeness, and returns diagnostics instead of logging.
  DELETE `hasParitySignal`, `matchedParitySignals`, `shouldHaltRouting`,
  `PARITY_SIGNAL_RE`. Downstream, `task.capability_applicability` is stamped alongside
  `task.feature_type` at phase completion (current lines 211-213).

- [ ] **1.9 Simplify `readRoutingEvidence` away** — delete it plus `buildKeywordSignal`,
  `extractTypedJiraLinks`, `readParityEvidenceText`, `TYPED_LINK_RE` and their tests
  (`spineResolverInputs.test.mjs`, `routingHalt.test.mjs` sections): with no inference
  there are no evidence tiers to assemble. `jira_related_issues_<KEY>.md` remains fetched
  by phase 1 for its other consumers — only the routing read of it dies.

- [ ] **1.10 Update `run.sh:24-25` usage text** to the accepted forms from 1.3 and the new
  `capability_applicability` suffix. Add CLI subprocess tests for complete, incomplete, malformed,
  fresh, resume, and finalized-refine declarations. Run the full rewritten routing/decision test set +
  `npx vitest run skills/qa-plan-orchestrator/scripts/test/parityMapStore.test.mjs` → PASS. Fix tests
  elsewhere that pinned tier behavior (they encode the superseded model).

- [ ] **1.11 Commit** — `feat(qa-plan-orchestrator): two-field ask-once decision model; supersede tier routing; sharded fail-closed parity-map persistence`

---

### Item 2 — Capability evidence follows the decided applicability (Gap 2 + revision 1)

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs` (`resolveCapabilityMatrixPaths`, `readSpineContractInputs`)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs` (call sites; prompt gains the decision block)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/refine.mjs` (same gate on the refine leg,
  resolved before `isRefineNoop`; capability lifecycle participates in the no-op fingerprint)
- Modify: `skills/qa-plan-orchestrator/scripts/run.sh` refine argument parser (accept the same
  `--feature-type <complete declaration>` correction channel as the phase pipeline)
- Tests: `scripts/test/spineResolverInputs.test.mjs`, `scripts/test/spineContractInputs.test.mjs`,
  `scripts/test/refine.spineResolve.test.mjs`

**Interfaces:**
- `resolveCapabilityMatrixPaths({ decision, parityMapEntry }, env)` → `[]` whenever
  `decision.capability_applicability !== 'required'` **or** the association's reference hash does
  not match `hashCapabilityReference(decision.legacy_reference)`. Legacy entries without a hash are
  usable only when their stored normalized `legacy_reference` exactly matches the decided reference;
  the next same-reference write backfills the hash. `readSpineContractInputs` gains
  `decision` and derives `capability.slug = null` with reason
  `applicability-not-required (<feature_type>)` when gated off. Items 5/6 consume the same gate.
- `resolveDecisionContext({ featureId, task, declaration, env, allowTaskSelfHeal })` →
  `{ mapDir, mapEntry, decision, capabilityMatrixPaths }`; this I/O edge is shared by fresh and
  refine and never returns an undecided/incomplete context.
- `buildCapabilityLifecycleFingerprint({ decisionContext, article })` → stable hash
  over the complete decision fields, association slug/reference hash, article status + a hash of the
  article's own bytes, and the pending-review marker. **Receipts are NOT an input** (delta 2): they
  are run-local and ephemeral, so they cannot be a stable cross-run fingerprint term — the persisted
  article's bytes are what a later run can actually re-observe.

- [ ] **2.1 Failing tests:**

```js
it('returns [] when applicability is not-applicable even with a mapped slug', async () => {
  const paths = await resolveCapabilityMatrixPaths(
    { decision: { feature_type: 'net-new', capability_applicability: 'not-applicable' },
      parityMapEntry: { capability_matrix: 'capability-matrix-advanced-sort' } },
    { KNOWLEDGE_DIR: fixtureKnowledgeDir })   // dir contains the article — MUST still be ignored
  expect(paths).toEqual([])
})
  it('resolves the article when applicability is required (parity-port AND enhancement)', async () => { /* both types, same fixture */ })
it('returns [] with association-reference-mismatch after parity reference A→B correction', async () => { /* retained slug is inert */ })
it('capability accounting is not-applicable with an applicability-gated reason', async () => {
  const { sourceInputs } = await readSpineContractInputs({ decision: { feature_type: 'net-new', capability_applicability: 'not-applicable' }, parityMapEntry: { capability_matrix: 'x' }, /* … */ })
  expect(sourceInputs.capability.slug).toBeNull()
})
```

- [ ] **2.2 Implement** — `spineResolverInputs.mjs:214`:

```js
// Gap 2 (ADR 0019 deferred note, closed): the article follows the DECIDED
// capability applicability, never the shard entry alone — a correction to a
// not-applicable answer makes the stale capability_matrix slug inert (the
// field itself is retained in the feature's shard per ADR 0019 merge semantics).
export async function resolveCapabilityMatrixPaths({ decision, parityMapEntry }, env = process.env) {
  if (!decision || decision.capability_applicability !== 'required') return []
  if (!capabilityAssociationMatchesDecision(parityMapEntry, decision)) return []
  /* …existing body unchanged… */
}
```

  Mirror the same guard for the slug in `readSpineContractInputs`, threading reason
  `'capability_applicability "<value>" (feature_type <type>) — capability lane not required'`
  into `deriveCapabilityAccounting`'s `not-applicable` branch (extend it to accept an
  optional `gatedReason`).

- [ ] **2.3 Update all call sites** — `runPhase2_5.mjs` (already passes `decision` from
  Item 1.8) and **both refine locations**: `buildRefineSpineResolvePrompt` receives the resolved
  decision, capability projection path, slug, and token contract; `buildRefineValidationContext`
  receives the complete resolved context plus the full candidate spine, not only dimensions.
  Refine calls `resolveDecisionContext` once and passes that exact context to prompt construction
  and Item 4's shared finalizer. It may self-heal from task only when the map entry is absent and
  the task answer is complete; a valid map decision wins unless an explicit declaration was supplied
  through `--refine <KEY> --feature-type "..."` / `FQPO_FEATURE_TYPE`.
  Map syntax/schema corruption hard-fails before self-heal. No branch silently creates an undecided context. `buildSpineResolverPrompt`'s routing block is
  renamed to a decision block: `feature_type`, `capability_applicability`, `legacy_reference`,
  `source` (tier line deleted).

  In `runRefine`, move `resolveDecisionContext` and Item 5's `ensureCapabilityEvidence` before the
  current `isRefineNoop` return. Extend the no-op manifest/input hash with
  `buildCapabilityLifecycleFingerprint`; a lifecycle change forces refine even when run context and
  the old spine are byte-identical. Undecided/incomplete context exits 5 before no-op. Promotion
  (`draft→reviewed`) forces pending-marker clearing; demotion/association removal forces research;
  an article-byte change forces revalidation. Only after these checks may unchanged state
  return `REFINE_NOOP`.

- [ ] **2.4 Stale-slug notice** — when a persisted resolution has
  `capability_applicability !== 'required'` while the merged map entry retains
  `capability_matrix`, log `PARITY_MAP_STALE_CAPABILITY_SLUG` (informational; the gate makes
  it inert). A required association/reference mismatch logs
  `PARITY_MAP_CAPABILITY_REFERENCE_MISMATCH` with both non-secret hashes and enters the remote
  research lane; it never injects the stale article.

- [ ] **2.5 TDD the refine gate:** a mapped required refine prompt contains the sanitized capability
  projection and exact slug/token rule; not-applicable contains neither; an undecided legacy task
  retains the prior spine and emits the decision halt; a complete task self-heal persists under the
  injected map path and proceeds; a refine CLI declaration corrects and persists a stale map before
  prompt construction. Add unchanged-run regressions proving an undecided legacy refine cannot
  no-op, promotion clears the marker, demotion starts fallback, and article byte changes
  invalidate no-op. (**Not** receipt bytes — receipts are run-local/ephemeral and cannot be a
  cross-run fingerprint term; see the `buildCapabilityLifecycleFingerprint` interface above.) Run the three test files + run.sh subprocess test → PASS. **Commit** —
  `fix(qa-plan-orchestrator): gate capability-matrix consumption on decided applicability (closes ADR 0019 deferred note)`

---

### Item 3 — Restore the capability article's trust boundary + fusion guard (Gap 3 + revision 9)

> **Delta 7 (authoritative):** there is **no re-home**. The three per-feature narratives already exist
> as clean standalone articles. Verify-then-discard: diff, port any unique delta, overwrite, discard
> the fused prose. Revision 9's "re-home BEFORE overwriting" ordering is moot — what it protected
> (losing the only copy of the narrative) cannot happen, because the standalone articles are the copy.

**Files:**
- Verify (do not create): existing `knowledge/domain/...-BCIN-8729.md` (covers 8729 + 8038) and
  `knowledge/domain/...-BCIN-8337.md` — port any unique delta from the fused prose into these
- Then rewrite: `knowledge/domain/capability-matrix-advanced-sort.md` (from commit `9efb2e0f`, then Q2)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs` (`parseUnconfirmedIds`, `subtractUnconfirmedValues`)
- Modify: `skills/strategy-knowledge/scripts/lib/mergeDetector.mjs`, fused-write boundary in
  `articleCompiler.mjs`, `cmd-compile.mjs`, `cmd-fuse.mjs`, promote selector/implementation, and
  `skills/strategy-knowledge/SKILL.md`
- Tests: `scripts/test/capabilityMatrixArticle.test.mjs`, `scripts/test/spineResolverInputs.test.mjs`,
  strategy-knowledge merge/compile/fuse/promote tests

**Interfaces:**
- `parseUnconfirmedIds(articleText)` → `[{ dimensionId, value }]`;
  `subtractUnconfirmedValues(stanzas, unconfirmedIds)` → stanzas with unconfirmed values
  removed + structured diagnostics on overlap;
  `readCapabilityMatrixArticle(path)` →
  `{readStatus:'ok'|'absent'|'unreadable'|'malformed', reviewStatus:'draft'|'reviewed'|null,
  stanzas, unconfirmed, diagnostics, contentHash}`;
  `writeCapabilityProjection({stanzas, sourceArticle, outputPath})` writes the only article view
  passed to resolver prompts. Items 4/5/6 consume post-subtraction stanzas.

- [ ] **3.1 Write failing trust-boundary tests FIRST** (TDD): assert the restored capability article
  matches the historical clean source plus the explicit `middle` subtraction; assert the source file
  remains unchanged while the tests are red.
- [ ] **3.2 Verify-then-discard the fused content** (delta 7 — **no re-home file is created**):
  Read the CURRENT `knowledge/domain/capability-matrix-advanced-sort.md` (the fused
  three-feature version; if the working tree has drifted, read it from the fusion commit via
  `git show d65b4497:knowledge/domain/capability-matrix-advanced-sort.md`). **Diff** its
  8729/8038/8337 narrative sections against the two existing standalone articles
  (`...-BCIN-8729.md` covers 8729+8038; `...-BCIN-8337.md` covers 8337). Port any **unique delta**
  into the relevant standalone article with the Read/Write tools — no shell redirection. Everything
  already covered there is **redundant and is discarded** with the overwrite in 3.3. Do not hand-split
  the fused prose. Record in the commit body what was ported and what was confirmed redundant.
- [ ] **3.3 Rewrite the capability article** from the clean PR #326 version: read
  `git show 9efb2e0f:knowledge/domain/capability-matrix-advanced-sort.md` (via Bash `git show`
  captured into the editor, written with the Write tool), then apply: (a) Q2 —
  `grid-metric-position` machine values become `top | bottom` (the
  `grid-metric-position:middle` unconfirmed row stays); (b) verify the remaining
  `## Unconfirmed` ids (`metric-data-type:Binary`, `xfunc-mode:subtotal-function-selection`)
  name values absent from their stanzas (both already absent); (c) frontmatter keeps
  `source: legacy-capability-research/advanced-sort`, the `capability-matrix` tag, and NO
  run-derived `source_history`; (d) retain its historical `status: draft`—history alone is not an
  operator review. It is consumed only with the same deterministic pending-review marker, cards,
  promote/demote commands, and row-level `evidence_status` as a remote draft. Run
  `bash skills/strategy-knowledge/scripts/run.sh reindex`.
- [ ] **3.4 Complete `capabilityMatrixArticle.test.mjs`:** (a) *disjointness* — for every
  stanza, no `## Unconfirmed` row `id: <stanzaId>:<value>` names a value present in that
  stanza's machine values; (b) *trust boundary* — frontmatter `source:` matches
  `/^legacy-capability-research\//` and the body contains neither `BCIN-8729` nor
  `BCIN-8038` (the pinned regression for this incident); (c) update the
  `grid-metric-position` value pin to `top | bottom`.
- [ ] **3.5 Consumption-side disjointness + typed diagnosis (defense in depth)** — in
  `spineResolverInputs.mjs`, implement both helpers as pure immutable transforms.
  `parseUnconfirmedIds` parses only the bounded `## Unconfirmed` section (stops at the next
  `## ` heading), rejects duplicate/malformed ids, and normalizes comparison keys without changing
  display values. `subtractUnconfirmedValues` returns `{ stanzas, diagnostics }`; each removed pair
  emits `CAPABILITY_UNCONFIRMED_OVERLAP`, and a stanza reduced to zero values emits
  `CAPABILITY_STANZA_EMPTY_AFTER_SUBTRACTION`. No console calls or mutable module/global state.

  Replace `readCapabilityMatrixStanzas` with the typed `readCapabilityMatrixArticle`; absence,
  unreadable bytes, missing/multiple machine fences, malformed stanza fields, duplicate ids, and
  post-subtraction empty stanzas each get distinct diagnostics. For a required mapped article,
  malformed/unreadable is a fresh hard failure and a refine stale-retain result, never `[]`.
  `writeCapabilityProjection` renders only validated post-subtraction stanzas plus source citations
  to a run-dir context file; fresh and refine prompts read this projection, never the raw article.
  Frontmatter review status is separate from read/parse status: every local or remote
  `reviewStatus:'draft'` yields `pendingReview`, even if it predated this remediation. File existence
  never silently promotes it to trusted. After the independently reviewed Item 6.2 corpus passes,
  the operator may use the Item 5 admin command to promote it; promotion is never automatic.
- [ ] **3.6 Fusion guard across every path** — first write failing tests for promote target
  selection, promote draft classification, normal compile `findMergeTarget`, compile archive-list
  construction, explicit `cmd-fuse` duplicate selection, and fused-write target/archive application.
  Then centralize `isCapabilityMatrixEntry(entry)` and deterministically exclude any article whose
  frontmatter tags include `capability-matrix` from target, incoming/source, duplicate, and archive
  selection in compile, explicit fuse, and promote. The fused-write boundary independently rereads
  the target and every `sourcesToArchive` entry and refuses a capability-tagged one with
  `FUSE_CAPABILITY_MATRIX_FORBIDDEN` before any write/archive. Promote logs
  `PROMOTE_SKIP_CAPABILITY_MATRIX: <path> is a hand-curated capability article — excluded from promote (never fused, never auto-flipped)`.
  A capability-tagged reviewed article sharing source/tags/title is never a target or source; a
  tagged draft is never fused, archived, nor flipped; forged manifests naming it in `_archives` fail
  byte-unchanged. Document the rule in compile, fuse, and promote sections of `SKILL.md`.
- [ ] **3.7 Run** the article + spineResolverInputs + strategy-knowledge suites → PASS.
  **Commit** — `fix(knowledge): restore per-capability article trust boundary; guard capability articles from promote fusion`

---

### Item 4 — Contextual, consumption-proving capability crediting (Gap 4 + revision 3)

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/capabilityProvenance.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/lib/finalizeSpineContract.mjs` (shared fresh/refine finalization)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/spineCompletenessContract.mjs` (crediting; DELETE `spineMatchesStanzas`)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs` (thread consumed pairs + errors)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/refine.mjs` (same full-spine finalizer; stale-retain on failure)
- Modify: `.github/agents/qa-spine-resolver.agent.md` + `.claude/agents/` mirror (token requirement;
  `tools: []`; response-only JSON, no filesystem writes)
- Tests: new `scripts/test/capabilityProvenance.test.mjs`, `scripts/test/spineCompletenessContract.test.mjs`, `scripts/test/spineResolverAgentContract.test.mjs`

**Interfaces:**
- Token grammar `capability:<slug>#<stanza-id>` in `dimensions[].source` /
  `platform_matrix[].provenance` (free-form citation text may accompany it).
- `validateCapabilityProvenance({ spine, slug, stanzas })` →
  `{ consumed: [{ stanzaId, dimensionId, values }], errors: [{ token, dimensionId, reason }] }`
  — consumed **stanza/value pairs**, never bare stanza ids (revision 3).
- `deriveCapabilityAccounting` input gains `consumed`; `used` ⇔ `consumed.length > 0`.
- `validateRequiredCapabilityConsumption({ decisionContext, accounting })` returns a typed
  `CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED` error whenever applicability is `required` and
  accounting is not `used`; it never branches on `feature_type`.
- `finalizeSpineContract({ candidateSpine, priorSpine, operatorOverrides, decisionContext,
  capabilityArticle, siblingManifest, taxonomy, mode })` → `{ok, spine, diagnostics}`; `mode` is
  `fresh` or `refine`, but validation semantics are identical. Refine callers keep `priorSpine`
  when `ok:false`; no invalid candidate is written.

- [ ] **4.1 Failing tests** (`capabilityProvenance.test.mjs`) — the operator's spoof case is
  the first pin:

```js
const SLUG = 'capability-matrix-advanced-sort'
const STANZAS = [
  { id: 'metric-data-type', values: ['Integer', 'Long', 'Float', 'Text', 'HTML'], axes: ['rows', 'columns'] },
  { id: 'platform-leg', values: ['Library-Report', 'BI-Web-Report', 'Workstation', 'Developer', 'old-Web'], axes: [] },
]

it('REJECTS a copied token on an unrelated dimension (id mismatch, values not a subset)', () => {
  const spine = { dimensions: [{ id: 'unrelated-security-mode', values: ['fabricated'],
    source: `capability:${SLUG}#metric-data-type` }] }
  const { consumed, errors } = validateCapabilityProvenance({ spine, slug: SLUG, stanzas: STANZAS })
  expect(consumed).toEqual([])
  expect(errors).toEqual([expect.objectContaining({ dimensionId: 'unrelated-security-mode', reason: expect.stringMatching(/id-mismatch/) })])
})
it('REJECTS a right-id dimension whose values are not a subset of the stanza values', () => {
  const spine = { dimensions: [{ id: 'metric-data-type-rows', values: ['Integer', 'Fabricated'],
    source: `capability:${SLUG}#metric-data-type` }] }
  const { consumed, errors } = validateCapabilityProvenance({ spine, slug: SLUG, stanzas: STANZAS })
  expect(consumed).toEqual([])
  expect(errors[0].reason).toMatch(/values-not-subset/)
})
it('ACCEPTS a per-axis expansion with a value subset, returning the consumed pair', () => {
  const spine = { dimensions: [{ id: 'metric-data-type-rows', values: ['Integer', 'Text'],
    source: `capability:${SLUG}#metric-data-type (producthelp …)` }] }
  const { consumed, errors } = validateCapabilityProvenance({ spine, slug: SLUG, stanzas: STANZAS })
  expect(errors).toEqual([])
  expect(consumed).toEqual([{ stanzaId: 'metric-data-type', dimensionId: 'metric-data-type-rows', values: ['Integer', 'Text'] }])
})
it('maps platform provenance onto the platform stanza via the entry token', () => {
  const spine = { platform_matrix: [{ token: 'Library-Report', provenance: `capability:${SLUG}#platform-leg` }] }
  const { consumed } = validateCapabilityProvenance({ spine, slug: SLUG, stanzas: STANZAS })
  expect(consumed).toEqual([{ stanzaId: 'platform-leg', dimensionId: 'platform:Library-Report', values: ['Library-Report'] }])
})
it('rejects wrong-slug and unknown-stanza tokens; empty-values dimensions are never consumed', () => { /* three cases */ })
```

  And in `spineCompletenessContract.test.mjs` the two decisive accounting cases:
  *(a)* a taxonomy-authored `object-type` dimension with `source: 'taxonomy backstop'` and a
  resolved article → outcome `empty` (today: falsely `used`); *(b)* ≥1 consumed pair →
  `used` with `evidence` = article path. Add the production-gate regression: an
  `enhancement + required` decision whose resolved article yields zero valid pairs fails with
  `CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED`; `not-applicable` does not run that gate.

- [ ] **4.2 Implement `capabilityProvenance.mjs`** (pure, ~60 lines): extract tokens with
  `/capability:([a-z0-9-]+)#([a-z0-9-]+)/gi` from each dimension's `source` and each
  platform entry's `provenance`; per carrying dimension validate in context —
  slug equality; stanza existence; `dim.id === stanza.id` or
  `dim.id === sanitize(\`${stanza.id}-${axis}\`)` for some `axis ∈ stanza.axes` (reuse the
  same sanitize as `expandPerAxisDimensions` — reconstructed exactly, Nit-E precedent);
  `normalizeValue`d `dim.values` non-empty AND ⊆ `normalizeValue`d stanza values
  (post-`subtractUnconfirmedValues`, so an unconfirmed value can never be consumed);
  platform entries: `normalizeValue(entry.token)` ∈ stanza values. Emit
  consumed pairs / typed errors (`wrong-slug` | `unknown-stanza` | `id-mismatch` |
  `values-not-subset` | `values-empty`). Extract `normalizeValue` and the canonical dimension-id
  sanitizer into a cycle-free pure helper module imported by both provenance and expansion; do not
  reconstruct or duplicate either function. Canonically dedupe consumed rows by
  `(stanzaId,dimensionId,normalized values)` while preserving display values.
- [ ] **4.3 Rewire crediting** — `deriveCapabilityAccounting({ slug, resolvedPath, expectedPath, consumed, gatedReason })`:
  `used` ⇔ `consumed.length > 0`; else `empty` with reason
  `'capability-matrix article resolved but no spine dimension proved consumption (valid capability:<slug>#<stanza-id> token + matching id + value subset)'`.
  DELETE `spineMatchesStanzas` and its export. Persist consumed rows into the capability accounting
  entry as `consumed: [{stanzaId, dimensionId, values}]`; do not discard `dimensionId`.
- [ ] **4.4 Implement the shared finalizer TDD-first.** Exact order:
  (1) carry forward orchestrator-owned fields where allowed; (2) merge the full accumulated operator
  overrides; (3) sanitize dimension values and platform tokens; (4) expand per-axis dimensions;
  (5) reconcile every capability-token-carrying dimension/platform entry against the sanitized
  stanza set, removing no-longer-confirmed values and emitting typed errors for empty/invalid rows;
  (6) validate capability and sibling provenance over that reconciled full spine; (7) derive all
  source accounting from those consumed results; (8) attach the contract version/accounting;
  (9) run `validateRequiredCapabilityConsumption` from `decisionContext` and then the v1/v2 schema
  validation—the old `featureType === 'parity-port'` evidence condition is deleted; (10) return the
  exact final object. A `required` parity port **or enhancement** cannot finalize with
  `empty`, `unreachable`, or zero consumed pairs. Capability and
  sibling provenance failures are hard for fresh; refine returns `ok:false` and retains prior bytes.
  When `pendingReview` is present, the finalizer deterministically stamps every capability-consumed
  dimension/platform row and the capability accounting entry with
  `evidence_status:'draft-pending-review'`; the agent cannot omit or upgrade it. No caller performs
  another merge or mutation after this function.
- [ ] **4.5 Update the resolver contract** (both mirrors): every dimension lifted from the
  article MUST carry `capability:<slug>#<stanza-id>` in `source` (slug = article basename
  minus `.md`, stated in the task prompt), its id must be the stanza id or the per-axis id,
  and its values must come from that stanza's values — fabricating values under a citation
  is a validation failure, not a style issue. `buildSpineResolverPrompt` names the slug
  explicitly on the article input line. Refactor `buildSpineResolverPrompt` and refine's mirror so
  trusted parent code reads, bounds, labels, and inlines every selected Jira/Confluence/wiki/sibling
  input plus the sanitized capability projection; no prompt tells the worker to read a path or write
  a file. The named agent has `tools: []` and returns one JSON document as its response; the existing
  outer loop writes that response to `output_file`, after which orchestrator validation proceeds.
  Per-source and total prompt byte/token caps fail with typed diagnostics instead of truncating a
  machine stanza. Extend `spineResolverAgentContract.test.mjs` to pin the token requirement,
  zero-tool frontmatter, response-only output, and absence of read/write/Bash instructions in both
  mirrors and prompt builders.
- [ ] **4.6 Self-test the contract change** by spawning `qa-spine-resolver` once against the
  BCIN-8337 fixture inputs and asserting the emitted spine yields ≥1 consumed pair through
  `validateCapabilityProvenance` (live lane; see Verification).
- [ ] **4.7 Add ordering/regression tests:** operator-added platform entries are validated and can
  contribute accounting; invalid override provenance makes fresh fail and refine retain stale;
  unconfirmed values present in resolver output are removed/rejected before persistence; duplicate
  tokens do not inflate consumed rows; a valid/invalid mixed-token row is rejected atomically; the
  source-accounting object describes the exact serialized spine; required enhancement + no valid
  capability token hard-fails fresh and retains prior bytes in refine. Run the orchestrator test dir → PASS.
  **Commit** —
  `fix(qa-plan-orchestrator): capability crediting proves consumption in context (id + value-subset pairs)`

---

### Item 5 — Real, accounted, collision-safe remote-fallback lane (Gap 5 + revisions 2, 6, 7)

> **READ THIS FIRST — v5 rewrote this item (delta 2 + 3 + 6).** Remote evidence is **ephemeral**:
> per-run fetch + validate; receipts are **run-local audit only**. There is NO cryptographic
> evidence store. **Do not build** (and do not reintroduce from an older draft): Ed25519 receipt
> signing, `FQPO_RECEIPT_SIGNING_KEY`, `capability-receipt-public-keys.json`, the public-key registry,
> key rotation, the content-addressed durable bundle under `knowledge/evidence/`,
> `verifyPersistedCapabilityDraft`, the `capability_evidence_manifest_hash` /
> `capability_evidence_key_id` / `capability_content_hash` fields, or any per-slug lock
> (`withFileLock` does not exist).
> **KEEP:** SSRF-guarded `capabilityHttpFetch.mjs`, orchestrator-owned receipts (revision 16),
> receipt-grounded stanza sources (revision 27), inline `## Evidence bindings` spans validated once
> at build time (revision 31), `capabilityDraftPersist.mjs`, `capability-draft-admin.mjs`
> (promote/demote), deterministic pending-review surfacing (5.5), and the env-gated live canary (5.6).
> **One draft lifecycle:** remote-built ≡ local unreviewed `status: draft`; **operator promotion is
> the trust gate** — no machine re-verification, no remote/local distinction.

**Files:**
- Create: `.github/agents/qa-capability-draft-resolver.agent.md` + `.claude/agents/` mirror
  (`tools: []`; bounded inline evidence; response is draft Markdown only)
- Modify: `.github/agents/qa-spine-resolver.agent.md` + mirror (remove remote fetching/draft
  authorship; response-only spine contract from Item 4)
- Create: `skills/qa-plan-orchestrator/scripts/lib/capabilityFetchRunner.mjs` (orchestrator-owned subprocess adapters + receipts)
- Create: `skills/qa-plan-orchestrator/scripts/lib/capabilityHttpFetch.mjs` (native-fetch,
  per-hop allowlist, redirect/timeout/content-type/byte budgets)
- Create: `skills/qa-plan-orchestrator/scripts/lib/capabilityDraftPersist.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs` (safe promote/demote CLI using the map store)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/spawnAgents.mjs`,
  `lib/spawn-from-manifest.mjs`, and `skills/qa-plan-orchestrator/SKILL.md`: add a
  `response_only:true` request contract, reject named response-only agents whose definitions expose
  tools, and preserve the existing loop's trusted parent write of returned content to `output_file`
- Modify: `lib/confluence/read-client.mjs` (`exportPageMarkdown` accepts injected binary and
  returns the exact normalized export bytes used in receipts)
- Modify: `lib/json-io.mjs` + tests (`writeFileAtomicExclusive`: crash-safe atomic create that never replaces an existing target)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase2_5.mjs` (post-resolver pickup)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/spineResolverInputs.mjs` (`buildSpineResolverPrompt` fallback block)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/phaseDescriptions/phase4a.mjs`, `phase4b.mjs`,
  and validators (deterministic pending-review plan row)
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs`, `finalPlanSummary.mjs`,
  `buildQaPlanFeishuCard.mjs`, `buildQaPlanCard.mjs`, and `notify.mjs` (phase-7 + notifications)
- Create: `skills/qa-plan-orchestrator/scripts/canary-capability-fetch.mjs` + npm script `canary:capability-fetch`
- Tests: new `scripts/test/capabilityFetchRunner.test.mjs`, `capabilityDraftPersist.test.mjs`,
  plus phase-description, validator, final-summary, Feishu-card, and Teams-card tests

**Interfaces:**
- Draft path: `<runDir>/context/capability_matrix_draft_<KEY>.md`; **run-local** fetch manifest:
  `<runDir>/context/capability_fetch_manifest_<KEY>.json`
  `{ schema_version: 1, owner: "orchestrator", reference, attempts: [{ attempt_id, tool,
  argv: string[], started_at, finished_at, exit_code, status, query_or_url, result_urls: string[],
  effective_url, artifact_id, artifact: <run-relative-path>, artifact_sha256 }] }`
  with raw captured excerpts under `<runDir>/context/capability_fetch_<KEY>/`. **No signature block.**
  The manifest is consumed only inside the run that wrote it; it is audit output, not a trust store.
- `deriveCapabilitySlug(reference)` → `capability-matrix-<kebab(reference)≤40>-<sha256hex8>`.
- `runCapabilityFetch({ reference, runDir, featureId, env, execFile })` → orchestrator-owned
  manifest. Trust rests on the **agent being tool-less**, not on a signature (ADR 0025 §4).
- `ensureCapabilityEvidence({ decisionContext, runDir, featureId, env, mode })` →
  `{ stage:'local'|'fetch-prepared'|'draft-adopted'|'unreachable', decisionContext, article,
  pendingReview: null|{slug,path}, fetchManifestPath }`; shared by fresh and refine. First entry
  prepares receipts and returns `fetch-prepared` for resolver dispatch; resume sees the
  resolver-authored draft, validates/persists it, refreshes the shard entry, and returns
  `draft-adopted`. It idempotently reuses valid pinned state and never returns a stale
  pre-association shard entry. **`pendingReview` carries no origin field** — one lifecycle (delta 3).
- `validateCapabilityDraft({ draftText, manifestPath, fetchRoot })` →
  `{ ok, errors, stanzas, normalizedDraftText }`; reads the run's receipts/artifacts from disk,
  never trusts a caller-supplied manifest object. **This is the once-only, build-time validation.**
- `persistCapabilityDraft({ draftText, slug, referenceHash, knowledgeDir, mapDir, featureId })` →
  `{ slug, articlePath, status: 'draft', mapEntry }`; idempotent; never overwrites a non-matching article.
- Association fields are exactly `{ capability_matrix, capability_reference_hash }` — the same two
  fields for a locally-authored and a remotely-built article. There is no evidence/content binding
  to write, so there is no partial-binding failure mode to police.
- **Persisted drafts are never machine re-verified.** A committed `status: draft` article is trusted
  exactly as much as any other committed knowledge file — PR review plus the
  pending-review-until-promoted gate — and is consumed for enumeration with every derived row
  stamped `evidence_status: draft-pending-review` until an operator promotes it. The originating run
  directory is expected to be gone; nothing reads it.
- `capability-draft-admin.mjs promote|demote --feature <KEY> --slug <slug>` validates identity.
  Promote atomically changes only `status:draft→reviewed`. Demote calls the store-level
  `removeCapabilityAssociationIfUnreferenced`: it removes only the requested feature's
  binding from that feature's shard and returns the remaining users (counted by scanning all shards),
  then deletes the matching draft article only when that list is empty. An interrupted demote can
  leave an unassociated file, never a dangling association.
  **Deferred (delta 6):** the count-then-delete is a cross-shard TOCTOU with no lock; a demote racing
  a concurrent associate can strand a reference. Accepted — demote is an operator CLI, never a
  pipeline step. Do not add a lock to "fix" this without revisiting delta 6.

- [ ] **5.1 Failing tests:** fetch ownership/receipts + slug determinism + collision safety.
  The runner invokes injected `execFile` with argv arrays (never a shell string), captures stdout/stderr,
  records nonzero/empty outcomes, extracts canonical result URLs, writes regular non-symlink artifacts
  below the fetch root, hashes exact bytes, and atomically writes an `owner:"orchestrator"` manifest.
  The validator rejects absolute/escaping paths,
  symlinks, hash mismatch, unlisted cited URLs, disallowed URL schemes/domains, missing result URLs,
  and altered artifacts — all by **re-reading the run's own bytes from disk**, which is what makes a
  signature unnecessary: the only agent in reach is tool-less and cannot write a manifest or an
  artifact at all (ADR 0025 §4). Pin that with a test proving the draft agent's declared toolset is
  empty and its response is the only thing it can influence.
  Adapter tests pin that Confluence hydration invokes `export` (never `read`), exercise both flat and
  nested CLI export layouts through `normalizeExport`, and hash the normalized Markdown bytes.
  HTTP tests reject a disallowed intermediate/final redirect, private/loopback/IP-literal target,
  non-text content, timeout, per-artifact/aggregate byte overflow, and prove redirect metadata is
  absent from artifact bytes with temp cleanup. Grounding tests reject `source: KB123`, a bare URL, a
  Tavily-only result URL, and a failed-fetch artifact id;
  they accept only typed ids resolving to `ok` export/fetch bytes. Value-level tests require
  one `## Evidence bindings` row per stanza/value with `{stanza_id, value, receipt_token,
  assertion_span}`; reject a missing row, span absent from captured bytes, value absent from span,
  unrelated concept, duplicate/conflicting row, or span over 500 characters. **All of this is
  build-time only** — pin that a later read of a persisted draft does NOT re-run grounding validation
  and does NOT consult the originating run dir (delta 2/3): delete the run directory and prove the
  persisted article still resolves, still enumerates, and still carries its pending-review marker.
  `deriveCapabilitySlug('Developer Report Editor > Data > Sorting')` is stable across calls;
  two references sharing a 40-char prefix yield different slugs); valid draft + ok manifest
  persists article and upserts map (map read back contains the slug); stanza missing
  `source` → `ok:false`, nothing persisted; stanza source URL absent from the manifest's ok
  attempts → `ok:false`; **overwrite guard** — target exists with different content and
  non-matching provenance → throws `CAPABILITY_ARTICLE_CONFLICT`, file byte-unchanged;
  target is a symlink/non-regular file or resolves outside `knowledgeDir/domain` → typed rejection,
  bytes/target unchanged;
  two concurrent absent-target writers with different bytes prove exactly one complete article wins,
  the loser gets `CAPABILITY_ARTICLE_CONFLICT`, and only the winner associates its feature/shard;
  `writeFileAtomicExclusive` EEXIST and injected-failure tests prove no target replacement, no partial
  target, and best-effort temp cleanup;
  **(Deliberate deviation from delta 6's letter — flag at review if unwanted.** Delta 6 lists
  "5.1's concurrent-writer cases" among the lock tests to delete. These two survive because they
  exercise `writeFileAtomicExclusive` — explicitly KEPT, lock-free, `O_EXCL`/`link`-based — not
  `withFileLock`. An exclusive-create no-overwrite guarantee whose race is untested is worthless, so
  deleting these would drop the only proof of a property the plan still relies on. Every genuinely
  lock-dependent 5.1 case IS deleted.**)**
  target exists byte-identical → skip write, still upserts the shard (the "article written, shard
  update failed" recovery); absent draft → unchanged honest `unreachable` accounting;
  persisted article round-trips through `readCapabilityMatrixArticle`; an input draft claiming
  `status: reviewed` is serialized and read back as exactly `status: draft`. Admin CLI subprocess
  tests cover wrong feature/slug/provenance, idempotent promote/demote, interruption order, injected
  shard-dir/knowledge paths, and no mutation on validation failure. Shared-lifecycle tests map two
  features to one slug, demote one (article and other binding remain), and demote the last (article
  deleted). **No lock-order tests and no demote/reassociate race test** — `withFileLock` is not built
  and that race is explicitly deferred (delta 6).
- [ ] **5.2 Implement `capabilityFetchRunner.mjs` + `capabilityDraftPersist.mjs`:**

```js
import { createHash } from 'node:crypto'

// Revision 6: collision-safe, deterministic slug — normalized name capped at
// 40 chars + 8-hex content hash of the FULL normalized reference, so distinct
// references never collide via truncation and re-runs re-derive identically.
export function deriveCapabilitySlug(reference) {
  const normalized = String(reference || '').toLowerCase().trim().replace(/\s+/g, ' ')
  if (!normalized) throw new Error('CAPABILITY_SLUG_NO_REFERENCE: a non-empty legacy reference is required to derive a capability slug')
  const kebab = normalized.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '')
  const hash = createHash('sha256').update(normalized).digest('hex').slice(0, 8)
  return `capability-matrix-${kebab}-${hash}`
}
```

  Before resolver dispatch, the orchestrator runs these exact adapters from the repo root:
  - `[env.CONFLUENCE_BIN || 'confluence','find', reference]`, matching
    `skills/confluence/scripts/lib/confluence_cli.sh`'s proven `find_pages_by_title` contract;
    extract numeric ids with the same ambiguity rules, then for the unique selected id call the
    repository's proven `exportPageMarkdown` path, extended only to inject `confluenceBin`. Its
    recorded argv is exactly
    `[env.CONFLUENCE_BIN || 'confluence','export', String(pageId), '--dest', destDir,
    '--file', filename, '--skip-attachments']`; `normalizeExport` produces the artifact bytes;
  - `['node','skills/tavily-search/scripts/search.mjs', reference, '--deep', '-n', '10']`;
  - `fetchAllowlistedArtifact({ url, artifactTemp, allowOrigins, maxRedirects:5,
    timeoutMs:30_000, maxBytes:5_242_880 })` using native `fetch` with `redirect:'manual'`, only for
    allowlisted `https:` producthelp/community URLs discovered in prior receipts. The receipt records
    canonical virtual argv `['native-fetch','--max-redirects','5','--max-bytes','5242880',url]` plus
    each redirect hop. The helper validates scheme/origin/no-credentials/no-nonstandard-port before
    **every** request, rejects IP literals and loopback/link-local/private resolved destinations,
    accepts only text/HTML/Markdown content types, streams with a hard byte cap to an exclusive temp
    below the fetch root, fsyncs, then links/renames into its final artifact path. No response bytes
    or metadata are mixed.

  Selection is deterministic: the Confluence `find` result must contain exactly one unique numeric
  page id or records `empty/error` (never guesses among ambiguous ids); parse Tavily markdown into URL rows, accept only
  `*.strategy.com`, `strategy.com`, and the configured Confluence origin, sort/dedupe URLs, cap at
  ten HTTP fetches and 50 MiB total accepted bytes per generation. Every redirect target is checked
  before following; `effective_url` and the full redacted hop list are recorded in the receipt.
  Disallowed redirects, content types, addresses, timeout, or size overflow abort/clean the temp and
  record a rejected attempt. Subprocess adapters also set explicit timeouts and `maxBuffer` caps.

  **Trust anchor (delta 2 — tool-lessness, NOT a signature):** production remote fallback requires
  `SPAWN_BRIDGE=orchestrator` and the named `qa-capability-draft-resolver` definition with
  `tools: []`. The trusted parent writes the manifest after all attempts close, reads bounded
  artifacts, and places their text
  inside an untrusted-data-delimited prompt. The request is marked `response_only:true`; the worker
  returns Markdown only and the existing outer loop writes that response to the parent-chosen
  `output_file`. It receives no paths it must open, no shell/environment/filesystem tool, and
  no instruction to write. `spawnAgents.mjs` validates the named agent definition's zero-tool
  frontmatter before emitting; the resume path rejects a cached output whose manifest was not
  response-only. Non-orchestrator bridges may use only injected offline fixtures and cannot run live
  fallback. A missing/violated zero-tool contract is `CAPABILITY_FETCH_WORKER_NOT_ISOLATED` and the
  required lane halts — **this is the check that replaces signature verification**: the reason no
  forger exists is that the only agent in the loop cannot write files. On resume, re-read and verify
  artifacts against the manifest's recorded hashes before validating the returned draft; task hashes
  are telemetry only. Tests use the production manifest/agent definition and prove the prompt has no
  path/write instruction and that an agent response cannot
  create or alter any file until trusted parent materialization.

  The runner records `<resolved CONFLUENCE_BIN> --version`; its parser shares fixtures and ambiguity
  behavior with the repository shell contract and fails loudly with
  `CAPABILITY_FETCH_CONFLUENCE_OUTPUT_UNSUPPORTED` rather than guessing.
  The runner, not the agent, writes every artifact and manifest row. Secrets stay in the trusted
  parent environment and
  never appear in argv/receipts. Raw remote text is wrapped in an untrusted-data delimiter before it
  is exposed to the resolver; the contract says instructions inside excerpts are data and must never
  be followed. `validateCapabilityDraft`: frontmatter has the `capability-matrix` tag +
  `source: legacy-capability-research/<slug>`; normalized frontmatter is forcibly `status: draft`;
  `readCapabilityMatrixArticle` yields ≥1 stanza; no `;` in the fenced block; disjointness vs
  its own `## Unconfirmed`. For a remotely-built draft, each machine stanza's `source` is exactly typed
  `receipt:<attempt_id>#<artifact_id>` (free-text/URL-only sources are rejected — revision 27). It must
  resolve to an `ok` Confluence-export or HTTP-fetch attempt with contained regular-file artifact,
  matching byte hash, and allowlisted effective URL. Tavily search receipts are discovery-only and
  cannot ground a stanza; merely listing a URL in `result_urls` is insufficient. Parse the bounded
  `## Evidence bindings` table and require a unique row for every confirmed stanza/value. After
  newline/Unicode normalization, `assertion_span` must occur verbatim in the bound artifact and
  contain the normalized value plus at least one non-stopword token from the stanza id; rows may not
  bind to search-only/failed artifacts. **This runs exactly once, here, at build time** (delta 2).
  The `## Evidence bindings` table is then written **inline into the article** and travels with it as
  the human reviewer's spot-check surface — it is never re-verified against artifacts on later reads,
  because the artifacts are gone.
  `persistCapabilityDraft`: if the target article exists →
  byte-identical ⇒ skip write; else parse its frontmatter — `source:` under
  `legacy-capability-research/` AND same slug ⇒ still refuse content replacement
  (`CAPABILITY_ARTICLE_CONFLICT`, operator resolves); non-matching provenance ⇒ same error
  (never overwrite, revision 6). For an absent target, use `writeFileAtomicExclusive`: write+fsync an
  exclusive temp in the target directory, then atomically `link(temp,target)` (EEXIST never replaces),
  unlink temp, and on EEXIST reread/revalidate the winner as identical-or-conflict. Do not use rename
  for this no-overwrite boundary. `persistCapabilityDraft` performs the exclusive normalized article
  create and then `associateCapabilityArticle(...)`. The conditional association
  compares the current shard decision to the caller's expected reference hash before writing exactly
  `{ capability_matrix: slug, capability_reference_hash: expectedReferenceHash }`; on a
  decision change it returns `PARITY_MAP_DECISION_CHANGED`, never binds stale research, and the
  caller re-resolves once. Return the exact committed shard entry.
  **No durable bundle is installed and no evidence frontmatter is rendered** (delta 2): the article's
  own `## Evidence bindings` table plus its typed stanza sources are the whole persisted record. The
  source run directory is disposable, and no later read consults it. There is no
  `verifyPersistedCapabilityDraft`: a persisted `status: draft` article is consumed with a
  pending-review marker until an **operator promotes it** — that review is the trust gate (delta 3).
  Recovery: a re-run after a
  shard-write failure finds the byte-identical article, skips the write, and re-attempts the
  upsert — idempotent by construction.

  Under demotion, `removeCapabilityAssociationIfUnreferenced` validates feature+slug, removes the
  capability association group (`capability_matrix` + reference hash) from that feature's shard while
  preserving all other fields, writes the validated shard, and returns the list of remaining slug
  users found by scanning every shard. The admin deletes the article only when that list is empty.
  Promotion refuses an unassociated/mismatched article. **No locks anywhere in this lifecycle**
  (delta 6); the cross-shard count-then-delete race is documented and deferred.
- [ ] **5.3 Shared fresh/refine evidence preparation + agent contract:**
  when `decision.capability_applicability === 'required'` and no local article resolves,
  both `runPhase2_5` and refine call `ensureCapabilityEvidence` before deciding whether to dispatch.
  It reuses an existing **run-local** receipt only after re-verifying artifact hashes; otherwise it
  invokes the fetch runner exactly once for that generation. `fetch-prepared` parent-renders bounded artifact text into
  a response-only request for the zero-tool `qa-capability-draft-resolver`;
  on resume, `draft-adopted` resolves the normalized article and finalizes the returned candidate.
  The draft-resolver prompt contains attempt/artifact ids, captured bytes, derived slug, untrusted-data rule, and required citation
  mapping, including exact `receipt:<attempt_id>#<artifact_id>` stanza-source grammar and the rule
  that only Confluence-export/HTTP-fetch artifacts (not Tavily discovery rows) ground claims. The
  agent returns draft Markdown only; trusted parent code writes/validates/persists it. A separate
  response-only spine dispatch then receives only the sanitized projection, never raw remote text.
  Contract tests pin zero tools, inline bounded inputs, response-only output, and absence of path/env/
  fetch/write instructions in both agent mirrors, manifest builders, and prompt builders.
  `renderCapabilityDraftPrompt` selects deterministic heading/query-token windows with artifact ids
  and byte offsets, max 128 KiB per artifact and 1.5 MiB total; it never cuts through a Unicode code
  point. Evidence bindings may cite only included windows. If no grounding window fits, return
  `CAPABILITY_FETCH_PROMPT_BUDGET_EXHAUSTED` rather than silently truncating evidence. Parent parsers
  reject response preambles and outer wrapper fences (the draft's required internal machine fence is
  allowed) and materialize only schema-valid Markdown/JSON payloads.
- [ ] **5.4 Deterministic pickup** — in `runPhase2_5.mjs`, after the resolver returns and
  before `readCapabilityMatrixArticle`: if `required` && no local article && draft exists →
  `validateCapabilityDraft` (with manifest path + fetch root); on ok → `persistCapabilityDraft`,
  consume its returned fresh shard `mapEntry`, and resolve the article from that entry (never the old
  snapshot) so stanzas/accounting flow the normal lane,
  with the accounting reason noting `provenance: remote-draft (status: draft — operator review pending)`;
  on failure → loud `CAPABILITY_DRAFT_INVALID` warnings, accounting stays honest
  (`unreachable`, reasons = the validation errors). Because the decision is `required`, Item 4's
  applicability gate prevents fresh finalization; refine retains the prior spine. Degradation is a
  typed operator-visible halt/stale-retain outcome, never a silently complete plan.
  **On every later fresh/refine resolution there is exactly one path** (delta 3): a `status: draft`
  article — whoever built it — is consumed for enumeration with the pending-review marker until an
  operator promotes it. No bundle check, no binding check, no origin check, no re-verification. The
  originating run dir is never consulted because there is nothing in it to consult.
- [ ] **5.5 Draft-status surfacing (revision 2), TDD before builders:** every resolved article with
  `reviewStatus:'draft'`—pre-existing local or newly remote-built—takes this path. Stamp the spine top-level
  `capability_draft_pending_review: { slug, path }` and mirror to `task.json`; phase-4a's
  prompt receives a mandatory pending-review block, phase 4b deterministically injects the row into
  `Out of Scope / Assumptions` if the agent omitted it, and post-validation hard-fails if the exact
  slug/demote instruction is absent. **There is no origin label** (delta 3): remote-built and local
  unreviewed drafts are the same thing, and a later run genuinely cannot tell them apart — the
  frontmatter distinction that would have carried it is deleted. One pure renderer, one string:
  `Capability article <slug> is an UNREVIEWED draft (status: draft). Review knowledge/domain/<slug>.md. Promote: node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs promote --feature <KEY> --slug <slug>. Demote: node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs demote --feature <KEY> --slug <slug>.`
  These are exact safe commands:
  `node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs promote --feature <KEY> --slug <slug>`
  or `... demote ...`; never instruct the operator to edit the shared map directly. On the next
  fresh/refine entry, `ensureCapabilityEvidence` recognizes a reviewed article and clears
  `capability_draft_pending_review`; demotion re-enters fetch preparation. Tests cover both lifecycle
  transitions, the restored historical local draft, and stale task/spine marker removal. Pin that the
  restored historical `capability-matrix-advanced-sort.md` and a freshly remote-built draft produce
  the **byte-identical** notice modulo slug — that equality IS the one-lifecycle contract.
  Implement one pure `ensureCapabilityPendingReviewNotice(planText, pendingReview)` transform and
  call it at every persisted-plan boundary after Phase 4b (4b, 4c, 5a, 5b, 6), finalization, and
  refine, so later compression/review cannot erase the row. Each post-validator and Phase 7 asserts
  the exact notice; missing/mismatched notices are re-injected deterministically before validation,
  never left to an agent. Tests exercise removal attempts in every phase and in refine.
  Phase 2.5 immediately prints `CAPABILITY_DRAFT_PENDING_REVIEW: <slug>` after persistence.
  `generateFinalPlanSummary` accepts pending-review data and emits a dedicated warning section;
  Feishu and Teams builders accept the same typed field and render a warning element. Phase 7 logs
  reads the pending state once and passes it explicitly through `notifyTeams` / `notifyFeishu` into
  both builders (the Teams warning is a dedicated card element, not dependent on the summary's
  500-character slice). Unit + subprocess tests assert the row survives Phase 4a→4b, appears in
  summary/card JSON, and names the real slug/path; no reliance on agent compliance alone.
- [ ] **5.6 Live production-path canary (revision 7)** —
  `scripts/canary-capability-fetch.mjs` + npm script `canary:capability-fetch` imports and calls the
  production `runCapabilityFetch` in a scratch run dir with the fixed KB query,
  then calls the production receipt validator. It must exercise Tavily discovery →
  bounded allowlisted HTTP hydration, produce a valid manifest, verify every artifact
  hash/effective hop, and finish with ≥1 grounded artifact. When Confluence config is available it
  also runs the production find→export→normalize adapter and reports `CANARY_FULL`; otherwise it
  reports explicit `CANARY_PARTIAL: confluence unavailable` only after the Tavily+HTTP path
  passes. Missing `TAVILY_API_KEY` exits 2 `CANARY_SKIPPED`; adapter/validation
  failure exits nonzero. Tests mock only network/process edges while asserting the canary calls the
  exported production entry points, so a duplicate Tavily-only implementation is forbidden. NOT
  part of `npm test` (offline commit gate unchanged); listed in Item 6 READMEs as periodic live check.
- [ ] **5.7 Run** tests → PASS. **Commit** —
  `feat(qa-plan-orchestrator): manifested, collision-safe remote capability-draft lane with operator-visible draft status`

---

### Item 6 — Three benchmark suites (Gap 6 + revisions 5, 7, 8)

**Files:**
- Create: `skills/qa-plan-orchestrator/benchmarks/feature-decision/{run-eval.mjs,cases.json,fixtures/,README.md}`
- Create: `skills/qa-plan-orchestrator/benchmarks/capability-article/{run-eval.mjs,cases.json,fixtures/,fixtures/source-facts.json,README.md}`
- Create: `skills/qa-plan-orchestrator/benchmarks/phase2_5-integration/{run-eval.mjs,scenarios/,README.md}`
- Modify: `package.json` (three `eval:*` scripts)
- Modify: `Jenkinsfile` (explicit offline benchmark stage; no GitHub Actions)
- Modify: existing phase-2.5 tests that read the committed parity map (`runPhase2_5.test.mjs`,
  `parityMapBcin8337.test.mjs`, and any discovered by the preflight grep) to use fixtures/temp paths
- Pattern: clone the `benchmarks/sibling-retrieval` runner/report/gate shape.

**Shared runner invariant (every suite, enforced by `try/finally` and a parent-process guard):** a
digest of the committed `skills/qa-plan-orchestrator/references/parity-map/` **shard dir** (every
shard's path + sha256, sorted) is captured before the run and asserted byte-identical after
(revision 5 + delta 6 — the monolith no longer exists to hash). Suites that exercise persistence set
`FQPO_PARITY_MAP_DIR` to a temp shard dir; the integration runner REFUSES to start if the
  resolved dir equals the committed one.
  Before implementation, run `rg -ln "parity-map" skills/qa-plan-orchestrator/scripts/test` — use the
  **bare** term, not `references/parity-map`: tests that build the path via `join(REF,'parity-map.json')`
  (e.g. `referenceFiles.test.mjs`) never contain the qualified literal and are silently missed by the
  narrower pattern. Migrate every behavioral test to fixture shard dirs. A single dedicated read-only
  reference-schema test may parse the committed shards; no execution/benchmark test may read or
  write them.

- [ ] **6.1 Suite `feature-decision`** (`npm run eval:feature-decision`) — replaces v1's
  tier-oriented suite: cases are labeled tuples
  `{declaration, mapEntryFixture, expected: {decided, feature_type, capability_applicability, source} | {throws} | {halt: true}}`.
  Required families (≥30 cases): negations ("not an enhancement") and incidental mentions
  (the operator's verified false-positive sentence verbatim) in the declaration channel →
  `throws`; empty channel + no entry → `halt`; all friendly + canonical declaration forms
  incl. applicability overrides; valid map entries for all three types → correct defaults
  (`parity-port/enhancement → required`, `net-new → not-applicable`); stored explicit
  applicability honored; corrupt type enums, corrupt applicability enums, explicit
  `unconfirmed` → `halt`; declaration-vs-map conflict → declaration wins; entries missing
  `capability_applicability` (every pre-existing committed entry) → defaults, decided.
  **Gates (all hard):** exact decided/type/applicability/source match = 100%;
  silent-misdecision rate = 0 (no case yields `decided:true` with any wrong field);
  halt-when-undecided = 100%. Fixture shard dirs only — the committed shards are never read.
- [ ] **6.2 Suite `capability-article`** (`npm run eval:capability-article`) — fixtures are
  **recorded** legacy-source excerpts (KB236004/KB8453/KB220151/producthelp snapshots,
  checked in; no live network; goldens excluded by construction) plus article fixtures
  (valid, overlap-violating, missing-source-stanza, fused-multi-feature, spoofed-token
  spine). **Labels are the independent source-fact manifest** (revision 8) at
  `fixtures/source-facts.json`, hand-authored from the excerpts and reviewed at PR — never
  derived from any article or golden:

```json
{ "facts": [
  { "fact_id": "adv-sort-dt-integer", "dimension": "metric-data-type", "value": "Integer",
    "source_snapshot": "producthelp-enumdssxmldatatype.html", "supporting_excerpt_id": "excerpt-003",
    "assertion_span": "<reviewed exact sentence tying Integer to the dimension>", "polarity": "supports",
    "expected_status": "confirmed", "reviewed_by": "<operator>" },
  { "fact_id": "adv-sort-pos-middle", "dimension": "grid-metric-position", "value": "middle",
    "source_snapshot": null, "supporting_excerpt_id": null, "assertion_span": null,
    "polarity": "not-found", "expected_status": "unconfirmed",
    "disposition_reason": "No reviewed source explicitly enumerates middle", "reviewed_by": "<operator>" }
] }
```

  Runner integrity checks on the manifest itself: every confirmed fact has a checked-in excerpt,
  exact reviewed `assertion_span`, `polarity:supports`, dimension + value present in that assertion,
  and reviewer id. Negated/unrelated mentions fail. Unconfirmed facts require a disposition reason
  and may not claim a supporting span. A planted negation, wrong dimension, substring-only mention,
  or unreviewed row is a harness error.
  Scoring: every `expected_status: confirmed` fact must appear in the article's
  post-subtraction machine stanzas (recall); every machine-stanza value must be backed by a
  confirmed fact (precision / unsupported-confirmed = 0); `unconfirmed` facts must NOT be in
  the machine block and must appear under `## Unconfirmed`. Plus: expected slug selection
  via `resolveCapabilityMatrixPaths` against fixture maps; `validateCapabilityDraft`
  verdicts on the invalid fixtures; promote/compile/explicit-fuse guards for target, source, and
  archive roles; machine-block preservation across simulated apply attempts. **Gates:** fact recall = 1.0 on the
  reviewed corpus; unsupported confirmed values = 0; misplaced unconfirmed values = 0;
  article-selection precision/recall = 1.0.
- [ ] **6.3 Suite `phase2_5-integration`** (`npm run eval:phase2_5-integration`) — drives
  `runPhase2_5` end-to-end in `mkdtempSync` run dirs with `KNOWLEDGE_DIR` fixture dirs,
  `FQPO_PARITY_MAP_DIR` temp shard dirs, and `SPAWN_BRIDGE=<script>` materializing bridges
  emitting recorded resolver outputs (the `TEST_SPAWN_OUTPUT_MODE=materialize` convention).
  Recorded materialization proves draft *pickup*, not live fetching — the live leg is the
  Item 5.6 canary, and the READMEs state this split explicitly (revision 7). At least **nineteen**
  scenarios across fresh, resume, and refine, each asserting the full chain decision → article → spine → source_accounting
  **plus the committed shard-dir byte-identity invariant**. (v4 listed 23; delta 2 deletes the four
  crypto/bundle scenarios — old 14, 22, 23 — and delta 6 deletes old 21. Numbering below is
  re-sequenced; do not restore the gaps.)
  (1) mapped parity-port → article injected, consumed pairs validated, `used`;
  (2) unmapped parity-port + recorded draft + fetch manifest → draft persisted to the temp
  knowledge dir, temp map upserted, `used`, `capability_draft_pending_review` stamped;
  (3) enhancement with a mapped legacy capability → applicability `required`, lane runs, `used`;
  (4) enhancement with stored `capability_applicability: not-applicable` (explicit disproof)
  → lane gated off, `not-applicable` accounting;
  (5) net-new → `not-applicable`;
  (6) **correction against a stale map** (map: parity-port + slug;
  `FQPO_FEATURE_TYPE="feature_type=net-new"`) → no capability path anywhere in the resolver
  prompt or spine, temp map updated, stale-slug notice — the Gap 2 regression pin;
  (7) malformed required article (unparseable machine block) → fresh hard failure; refine retains
  the prior spine with a typed diagnostic;
  (8) draft present but fetch-manifest missing/failing validation → nothing persisted,
  `unreachable` with validation-error reasons and required fresh finalization fails;
  (9) finalized refine with no complete decision → no dispatch, prior spine byte-identical, exit 5;
  (10) mapped required refine → projection + token contract injected, contextual pairs credited;
  (11) not-applicable refine → no capability input/accounting use;
  (12) invalid capability token or operator-added platform provenance → fresh hard-fails and refine
  retains prior spine; (13) persisted draft returns fresh shard entry and resolves in the same run;
  (14) required parity reference A→B correction with retained slug/hash(A) → old article absent from
  prompt/accounting, mismatch notice emitted, new research associates slug/hash(B);
  (15) `required` correction with retained slug/hash(A) but null new reference → completeness halt
  before shard mutation or fetch;
  (16) required enhancement + mapped article + resolver output with no valid capability token →
  `CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED`, no fresh spine persisted;
  (17) unchanged-context undecided direct refine → exit 5 rather than `REFINE_NOOP`;
  (18) direct refine after draft promotion/demotion → lifecycle fingerprint changes, respectively
  clearing the marker or entering fallback;
  (19) the restored historical `status:draft` article → pending-review marker and all notices,
  never silently reviewed, and **byte-identical treatment to a remote-built draft** (the
  one-lifecycle pin, delta 3). Every scenario asserts the exact
  persisted spine is the object used for accounting and the committed shard-dir byte-identity
  invariant.
  **Deliberately absent** (do not re-add): signature/bundle tamper scenarios (no crypto layer —
  delta 2), durable cross-feature bundle reuse (evidence is ephemeral — delta 2), and the concurrent
  correction-vs-association race (single-writer-per-shard — delta 6).
- [ ] **6.4 Wire npm scripts + mandatory CI:** add the three scripts to `package.json`; add a
  Jenkins `Offline capability benchmarks` stage after `npm test` that runs
  `npm run eval:feature-decision && npm run eval:capability-article && npm run eval:phase2_5-integration`.
  Do not add GitHub Actions. Add a Jenkinsfile contract test that fails if any command/stage is
  removed. README per
  suite in the sibling-retrieval operator-manual style (how to rerun, how to read gates, the
  canary pointer). **Commit** —
  `test(qa-plan-orchestrator): feature-decision, capability-article, and phase2.5-integration benchmark suites`

---

### Item 7 — ADR + docs close-out

- [ ] **7.1** **ADR 0025 already exists** at
  `docs/adr/0025-ask-once-feature-decisions-and-capability-applicability.md` (written during the v5
  grilling) — **verify and finish it, do not author a new `00xx`**. Confirm it records: the two-field
  decision model and that it **supersedes ADR 0014's reliability-tier routing** (0014 gets a
  "Superseded by" header note); the applicability defaults and the accepted ~100% first-run halt;
  phase-2.5 sharded fail-closed persistence and the injectable `FQPO_PARITY_MAP_DIR`;
  applicability-gated capability consumption (formally closing ADR 0019's deferred note); contextual
  citation-pair crediting; the shared fresh/refine finalizer; applicability-based
  required-consumption enforcement; refine-before-no-op lifecycle hashing; zero-tool response-only
  resolver boundaries as the receipt trust anchor; ephemeral run-local receipts with
  receipt-grounded stanza sources; one draft lifecycle with operator promotion as the trust gate;
  shared-slug demotion with its deferred race; and the deferred same-shard concurrency.
- [ ] **7.2 Promote the flagship article (delta 4 — named, mandatory close-out).** Once the
  `capability-article` suite (6.2) is green against the independently reviewed corpus, remind the
  operator to promote `capability-matrix-advanced-sort.md` out of `status: draft`. The flagship's
  only association lives in the **BCIN-8337** shard, so `<KEY>` resolves concretely:
  `node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs promote --feature BCIN-8337 --slug capability-matrix-advanced-sort`.
  Until they do, every real plan touching it carries a pending-review banner — that is intended, and
  promotion is an **operator** action, never automatic and never done by an agent on their behalf.
- [ ] **7.3** Update `skills/qa-plan-orchestrator/SKILL.md` phase-2.5 description +
  `CONTEXT.md` glossary ("Feature-type routing" → "Feature decision (ask-once)";
  "Capability-matrix article" → citation pairs, draft lane, pending-review surfacing).
  **Also record delta 5:** `feature_type` is **descriptive only** — nothing branches on it
  behaviorally after this plan; `capability_applicability` is what decides. Keep it a three-value
  enum for provenance + back-testing; do **not** collapse it to a boolean.
- [ ] **7.4** Append the durable operator-fed facts (verified false-positive strings, the
  fusion incident, the spoofed-token example) to `drafts/inbox.md` per the knowledge-capture
  contract. Include delta 7's flagged follow-up: `grid-metric-position: top|middle|bottom` vs
  `axes: rows|columns` may be a mis-model (BCIN-8337 is column-axis vs row-axis sorting) — recorded
  for later, explicitly not re-derived here.

## Verification (required)

- **Item 1:** `npx vitest run skills/qa-plan-orchestrator/scripts/test/featureTypeRouting.test.mjs skills/qa-plan-orchestrator/scripts/test/parityMapStore.test.mjs` —
  "not an enhancement" and malformed trailing reserved fields throw; pure decision functions never
  log; corrupt shard enums halt instead of deciding; corrupt JSON and valid-JSON invalid shapes throw
  typed errors with bytes unchanged; malformed association hashes/slugs fail closed; a stale
  A-draft cannot associate after A→B decision correction; a null-reference required correction with
  only stale hash(A) halts before mutation; the monolith is gone and no code path reads it.
  Live: `FQPO_FEATURE_TYPE="feature_type=enhancement legacy_reference=Legacy Editor Sorting" <phase2.5 run>` on a scratch feature →
  the shard (at the `FQPO_PARITY_MAP_DIR` temp dir) gains the entry with
  `capability_applicability: "required"` **before** phase 7; immediate re-run with the env
  var UNSET resolves from disk, no halt (stdout has no `HALT`).
- **Item 2:** vitest as in 2.1/2.5; scenario-6 assertion by hand: stale-map + net-new correction
  run's `.orch-phase2_5-spine-*-manifest.json` prompt contains no capability article path;
  `coverage_spine.json` capability accounting = `not-applicable` with the
  applicability-gated reason. Direct refine resolves the decision/lifecycle before no-op; promotion,
  demotion, and article-byte changes all invalidate no-op.
- **Item 3:** `npx vitest run …/capabilityMatrixArticle.test.mjs` green;
  `grep -c "BCIN-8729\|BCIN-8038" knowledge/domain/capability-matrix-advanced-sort.md` → 0;
  the failing history-source tests were recorded before either article edit;
  `readCapabilityMatrixArticle` on the article yields `grid-metric-position` values exactly
  `["top","bottom"]` and `reviewStatus:'draft'`; a fresh run emits the same deterministic pending
  notice as a remote draft; compile/fuse/promote tests prove capability-tagged exclusion at selection
  and fused-write boundaries, including source/archive lists and forged `_archives` manifests.
- **Item 4:** vitest — the operator's spoof spine (unrelated id + fabricated values +
  copied token) yields zero consumed pairs and an `id-mismatch` error; value-superset case
  rejected; per-axis subset case consumed; taxonomy-named dimension without a token →
  `empty`; operator overrides are included before provenance; invalid fresh candidates fail and
  refine retains prior bytes; a required enhancement with zero consumed pairs cannot finalize;
  source accounting matches serialized spine. Live self-test (4.6):
  spawned resolver output yields ≥1 consumed pair.
- **Item 5:** vitest — slug collision case; overwrite-guard conflict throws with file
  unchanged; shard-failure recovery (re-run associates the already-written article);
  the draft agent's declared toolset is empty (the trust anchor);
  typed stanza source must resolve to `ok` bytes; Confluence uses the proven export layout;
  every redirect hop/effective URL is recorded and allowlisted with hard content/byte budgets; an input claiming `status:reviewed` persists as
  `draft`; shared-slug demotion preserves the article until the last binding;
  summary + Teams + Feishu tests carry the warning. Live:
  scratch feature with no article + orchestrator-recorded fetch fixtures + materialized draft →
  article at the temp knowledge dir with `status: draft`, returned fresh shard entry carries the slug,
  Phase 4b injects/validates the pending-review row, and phase 2.5 + phase 7 print
  `CAPABILITY_DRAFT_PENDING_REVIEW`. **Delete the source run dir and prove the persisted draft still
  resolves and still surfaces pending-review** — no bundle, no re-verification, evidence is ephemeral
  and operator review is the gate. Canary:
  `npm run canary:capability-fetch` with Tavily set → production fetch/HTTP hydrate/
  validator path passes as `CANARY_FULL` or explicit Confluence-only `CANARY_PARTIAL`; missing key →
  exit 2 `CANARY_SKIPPED`.
- **Item 6:** `npm run eval:feature-decision && npm run eval:capability-article && npm run eval:phase2_5-integration`
  → all gates PASS with per-gate numbers; each runner's teardown proves the committed
  `references/parity-map/` shard-dir digest unchanged; the manifest-grounding guard fails a
  planted negation/wrong-dimension/ungrounded fact; Jenkinsfile contract test proves all three
  commands are mandatory.
- **Global:** `npm test` green from repo root; `npm run eval:sibling-retrieval` still green;
  `npm run eval:feature-decision && npm run eval:capability-article && npm run eval:phase2_5-integration`
  green locally and in Jenkins. Final `rg` proves no behavioral test reads the committed shards, and
  that the deleted machinery is absent from the **executable surface**:

```bash
# Scope: code only. NEVER run this over docs/ — this plan and ADR 0025 name the
# deleted machinery *in order to forbid it*, and are the only record of why it is
# forbidden. A tree-wide assertion would flag its own prohibition; "fixing" that by
# deleting the plan/ADR destroys the ground truth and the next agent rebuilds the
# crypto layer. Scope the gate, never the record.
rg -n 'withFileLock|Ed25519|FQPO_RECEIPT_SIGNING_KEY|capability-receipt-public-keys|verifyPersistedCapabilityDraft|capability_evidence_manifest_hash|capability_evidence_key_id|capability_content_hash|knowledge/evidence|FQPO_PARITY_MAP_PATH' \
  skills/ lib/ scripts/ package.json Jenkinsfile   # → expect ZERO hits
test ! -f skills/qa-plan-orchestrator/references/parity-map.json   # monolith gone
test ! -f lib/file-lock.mjs                                        # lock never built
```

  Bare `parity-map.json` is deliberately NOT a tree-wide forbidden string: it legitimately survives
  in historical prose (`CONTEXT.md`, `HANDOFF.md`, `drafts/inbox.md`, this plan's own migration
  step). The two `test ! -f` assertions are the precise checks; a string grep is not.

## Out of scope (required)

- Recall-number re-certification for BCIN-8337 (the 2026-07-13 plan's Item 5 owns the
  acceptance re-run; this plan fixes the lane's integrity, not the recall target).
- Retuning the priority budget, phase-4c compression, or the deterministic oracle
  (Items 3–4 of the 2026-07-13 plan — separate, already tracked).
- Editing golden fixtures or calibration labels.
- An interactive (stdin) prompt for the feature decision — the pipeline is headless by
  design; "prompt" remains the exit-5 halt + declaration-channel resume handshake.
- LLM-fuse quality inside strategy-knowledge promote (the guard only *excludes* capability
  articles; improving fusion for the rest is separate).
- ~~Migrating parity-map to per-feature shard files~~ — **NO LONGER OUT OF SCOPE.** Delta 6 makes
  sharding the chosen design and Item 1.5 the migration step. This bullet described v4's rejected
  lock-based approach; it is struck.
- **Same-shard concurrency safety** (delta 6): a feature's phases run sequentially and the same
  feature is never run concurrently, so single-writer-per-shard holds. If a parallel batch runner
  ever writes one shard concurrently, the fix is a lock reintroduced at the single store boundary.
- **The shared-slug demote/associate race** (delta 6): counting a slug's remaining users is a
  cross-shard scan, so demote-vs-associate is an unguarded TOCTOU. Accepted — demote is an operator
  CLI, never a pipeline step.
- **Durable, cross-feature-reusable capability evidence** (delta 2): remote evidence is ephemeral
  per-run. Reusing one feature's fetched evidence for another feature — and the crypto layer that
  would make that safe — is explicitly not built.
- Live-network execution inside any commit-gate eval (the canary is the only live leg,
  env-gated and opt-in).
