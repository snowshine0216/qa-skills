# Ask-once feature decisions, applicability-gated capability lane, ephemeral remote drafts, and a sharded parity map

Status: accepted — **supersedes [ADR 0014](0014-feature-type-routing-reliability-tiers-and-parity-map.md)**; formally closes the deferred note in [ADR 0019](0019-parity-map-additive-capability-fields-merge-on-upsert.md); amends the parity-map storage shape ADR 0014/0019 assumed (single file → per-feature shards).

Context: an operator review of the 2026-07-13 parity-capability spec vs. the shipped
implementation (PR #326 + follow-ups) found six gaps (four P1). The remediation plan for them
was grilled on 2026-07-16; this ADR records the decisions that came out of that grilling, several
of which reshape ADR 0014's model.

## Decision

### 1. Feature decisions are ask-once, with no inference of any kind

A feature carries **two** persisted fields:

- **`feature_type`** ∈ `parity-port | enhancement | net-new` — **descriptive only** (see §2).
- **`capability_applicability`** ∈ `required | not-applicable | unconfirmed` — the **sole behavioral
  gate** on whether the legacy KB/community/producthelp capability lane runs and whether
  consumption is required.

The decision comes **only** from the operator declaration channel (`FQPO_FEATURE_TYPE` /
`--feature-type`) or the persisted parity-map shard. There is **no inference** — ADR 0014's T2
(typed Jira parity link) and T3 (keyword/label heuristic) are both **deleted**, not just T3. Any
feature without a complete decided answer **halts before dispatch** (exit 5) and asks once; the
answer is persisted and never re-asked.

Applicability defaults (overridable by an explicit `capability_applicability=` in the declaration):
`parity-port → required`; `enhancement → required`; `net-new → not-applicable`; anything
unresolvable → `unconfirmed` → halt.

**Accepted consequence (call it out — a future reader will notice the halt volume):** with no
inference and `enhancement → required`, the **first run of every un-mapped feature halts** (~100%
first-run halt rate). This is deliberate. The ask-once map converts each one-time declaration into a
permanent auto-decide, so the cost is one declaration per feature, once ever. This is the honest
price of "the guess tier must ask, never assert" taken to its conclusion.

### 2. `feature_type` is descriptive; `capability_applicability` decides

After this change nothing branches on `feature_type` behaviorally — its former two behavioral reads
(the `parity-port` parity-evidence gate in `spineCompletenessContract` and the keyword signal in
`spineResolverInputs`) are both deleted. Its only mechanical roles are (a) seeding the applicability
default and (b) carrying `legacy_reference` provenance (meaningful only for `parity-port`). It is
retained as a three-value enum for provenance and for ADR 0014's back-test corpus
(`classify(evidence) == recorded_label`) — **do not collapse it to a boolean**, or the
`legacy_reference` semantics are lost.

### 3. Required means consumed — gate on applicability, not type

Final validation requires at least one **contextually consumed** capability pair whenever
`capability_applicability === 'required'` — for parity ports *and* enhancements alike. Consumption
is proven by a `capability:<slug>#<stanza-id>` token whose carrying dimension id matches the stanza
(or a per-axis expansion) and whose values are a non-empty subset of that stanza's values; bare
token presence is not enough. A retained `capability_matrix` slug is **inert** unless its
`capability_reference_hash` matches the decided normalized `legacy_reference`.

### 4. Remote capability evidence is ephemeral (per-run fetch + validate), not a durable trust store

When `required` and no local article resolves, the orchestrator fetches remotely
(Confluence → Tavily discovery → allow-listed HTTP hydration), validates in-run, and emits a
reviewable draft article. Fetch receipts are **run-local audit only**. There is deliberately **no**
cross-feature cryptographic evidence store: no Ed25519-signed receipts, no public-key registry, no
key rotation, no content-addressed durable bundle, no per-use re-verification, and no
`capability_evidence_*` / `capability_content_hash` map fields.

Rationale: the draft-building and spine agents are **tool-less, response-only** — they cannot write
files, so receipt forgery is not in their power. A signature would only defend a *durable, committed,
cross-feature-reused* bundle against a forger without the key. We are **not** doing durable
cross-feature reuse, so that adversary does not exist and the entire crypto layer is unwarranted for
what is a P2 lane. The SSRF-guarded HTTP fetch, receipt-grounded stanza sources, and inline
`## Evidence bindings` value spans are kept.

### 5. One draft lifecycle; operator promotion is the trust gate

Remote-built and pre-existing local drafts are the **same thing**: an unreviewed `status: draft`
article. It is consumed for enumeration but every derived row carries
`evidence_status: draft-pending-review`, a pending-review notice names the exact promote/demote
commands, and `## Evidence bindings` assertion spans travel **inline in the article** so a human
reviewer can spot-check them. **Operator promotion** (`capability-draft-admin.mjs promote`) — not
machine re-verification — flips a draft to trusted. A committed draft article gets the same integrity
protection as every other committed knowledge file: PR review plus the pending-review-until-promoted
gate. There is no remote/local distinction to police.

### 6. The parity map is per-feature shards, lock-free

Storage moves from a single `references/parity-map.json` to per-feature shards
`references/parity-map/<KEY>.json`, injectable via `FQPO_PARITY_MAP_DIR`. Parallel feature runs
write **different files**, so there is **no write contention and no lock** — `withFileLock` /
`lib/file-lock.mjs` are not built. Correctness rests on: every shard write is a `writeJsonAtomic`
read-modify-write (atomic rename → never a torn shard), one fail-closed schema-validating store
boundary is the only read/update path, and single-writer-per-shard holds because a feature's phases
run sequentially within a run and the same feature is never run concurrently. Additive-merge
semantics (ADR 0019) are preserved per shard. The 2 existing monolith entries are hard-migrated into
shards and the monolith is deleted (no compatibility reader — one source of truth). Concurrency-safe
locking is **deferred**; if a parallel batch runner ever writes the *same* shard concurrently, a
lock reintroduced at the single store boundary is the fix.

A second, distinct deferred race lives one level up from same-shard writes: a capability slug can be
referenced from more than one feature's shard, and demotion (`capability-draft-admin.mjs demote`)
counts a slug's remaining users by scanning **every** shard before deciding whether to delete the
article — a read-then-delete over data that spans files no single atomic write can protect. This is
a genuine TOCTOU (an associate landing on a different feature between the scan and the delete could
strand a reference), accepted for the same reason as same-shard writes: demotion is an operator-run
CLI, never a pipeline step, so the race needs two humans — or a human and a live run — touching one
slug in the same instant. `removeCapabilityAssociationIfUnreferenced` removes only the calling
feature's own association group before it scans, so the failure mode is a stray *file*, never a
dangling *association*. If this is ever observed in practice, the fix is the same one named above: a
lock at the single store boundary, scoped to the slug rather than the shard.

### 7. One shared finalization pipeline for fresh and refine

Decision §3's contextual-consumption rule and §6's shard rules are necessary but not sufficient —
Gap 2 existed because the fresh (phase 2.5) and refine legs each reached for capability/decision
state independently and drifted. Both legs now resolve their decision through one function
(`resolveDecisionContext`) and finalize their candidate spine through one function
(`finalizeSpineContract`: merge operator overrides → sanitize → expand per-axis dimensions →
reconcile capability/sibling provenance → derive source accounting → stamp the contract version →
enforce required-consumption → validate). The two legs differ only in what happens on failure — fresh
hard-fails, refine retains the prior spine bytes — never in the validation rule itself, so a
capability citation that fresh would reject can never quietly finalize through refine.

Refine additionally hashes the capability **lifecycle** — the full decision, the association
slug/reference-hash binding, and the resolved article's own bytes (`buildCapabilityLifecycleFingerprint`)
— into its no-op fingerprint, resolved *before* `isRefineNoop` can return. A draft promotion,
demotion, or article edit changes this hash even when the run context and prior spine are otherwise
byte-identical, so none of the three can hide behind an unchanged `REFINE_NOOP`.

## Considered and rejected

- **Keep ADR 0014's reliability tiers with stricter parsing** — rejected: the operator mandated no
  inference; T2/T3 are a second signal surface to secure and test for near-zero benefit (typed
  parity links are empirically absent — BCIN-8337 has zero).
- **Durable, cryptographically-signed cross-feature evidence bundles** — rejected as
  over-engineered for a P2 lane whose only forger (the tool-less agent) cannot write files (§4).
- **Quarantine unreviewed drafts until promoted** — rejected: recreates the silent-skip failure this
  work exists to kill; instead consume + surface loudly (§5).
- **Shared parity-map file + `O_EXCL` (or PID-liveness) lock** — rejected in favor of shards, which
  are parallel-safe *by construction* and match the per-feature mental model, at the cost of a small
  boundary-contained migration (§6).

## Consequences

- Every un-mapped feature halts once on first run (§1) — accepted, ask-once amortizes it.
- The flagship `capability-matrix-advanced-sort.md` ships `status: draft` and will surface a
  pending-review banner on real plans until an operator promotes it; promotion is gated on the
  independent `capability-article` benchmark corpus passing, and is a named close-out step.
- Concurrency safety for same-shard writes, and the cross-shard shared-slug demotion race, are both
  deferred, not solved (§6).
- Fresh and refine share one finalization pipeline (§7); a capability/sibling provenance rule change
  only ever needs to change in one place, and a lifecycle change (promotion, demotion, article edit)
  can never hide behind an unchanged `REFINE_NOOP`.

## Incident note (why the trust boundary broke)

The checked-in `capability-matrix-advanced-sort.md` was fused with two unrelated features by
strategy-knowledge `promote` (auto-run in QPO Phase 0): an LLM fuse fires for any same-type draft
sharing ≥1 tag, and the capability article's broad tags made it a fuse magnet — **and the fuse
flipped it to `status: reviewed`, which is how a machine-merged article bypassed review**. The
remediation restores the clean single-feature article, keeps it `status: draft`, and excludes any
`capability-matrix`-tagged article from every fuse path (target, source, duplicate, and archive
roles).
