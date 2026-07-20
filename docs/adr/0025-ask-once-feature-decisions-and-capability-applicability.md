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

## Amendment (2026-07-17, `docs/2026-07-17-capability-evidence-acquisition/plan.md`, Tasks 5-6) — §3 blocks every leg, discovery proposes before research, exit code 6

§3's original text ("Final validation requires at least one contextually consumed capability pair
whenever `capability_applicability === 'required'`") did not state *which* legs of execution that
validation actually ran on, and in the shipped implementation it ran on fewer than the decision
implies.

**§3 amendment — the gate now blocks fresh, finalized re-entry, and refine alike.** Until this
plan, `runPhase2_5.mjs`'s required-consumption check was gated behind a `freshAuthoring &&` guard —
only a never-finalized run could be blocked by it. A finalized re-entry (self-heal path) or a
`--refine` round could silently finalize, or keep refining, a `required` decision that had consumed
no capability evidence at all — the gate existed and was unconditionally documented, but two of its
three legs were unenforced in practice. The guard is now dropped: the check fires on every leg
(fresh authoring, finalized re-entry, and refine's own `resolveRefineSpine`), sharing one code path
because of §7's `finalizeSpineContract`. A pre-existing, narrower diagnostic in
`spineCompletenessContract.mjs` (`SPINE_PARITY_EVIDENCE_MISSING` / `evaluateParityGate`, v2-plan-only)
that fired on an overlapping condition is retired in favor of this strictly broader one, which is now
computed unconditionally rather than only for v2 plans; `spineCompletenessContract.mjs`'s `warnings`
return value is consequently permanently empty and kept only for return-shape stability.

**New exit code 6 — `CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED`.** This is the gate's own thrown
error, `error.code = 6`, on both the `runPhase2_5.mjs` and `refine.mjs` legs. It is the first free
CLI exit code; the full map, independently re-enumerated against the source (every reader should
re-derive this rather than trust a paraphrase, since a stale line-number citation is exactly the
class of error this amendment exists to correct for):

| Code | Site | Meaning |
|---|---|---|
| 0 | every leg's success path / `SPAWN_MANIFEST:` dispatch | success |
| 1 | `runPhase.mjs:280` (usage: missing phase-id/feature-id); `runPhase.mjs:347` / `refine.mjs:983`'s generic catch-all (`Number.isFinite(error.code) ? error.code : 1`) | usage error, or **any thrown `Error` that never set `.code`** — this bucket also catches the capability-discovery-proposed halt (below), which is an ordinary uncaught `Error` |
| 2 | `runPhase.mjs:1412` (`REMEDIATION_REQUIRED`, `error.code = 2`) | Phase 1 source-artifact incompleteness |
| 3 | `runPhase0_5.mjs:35`; `refine.mjs:754` | `HALT_UX_PREFLIGHT` — Figma/UX evidence preflight |
| 4 | `refine.mjs:720` | `HALT_REFINE_PARSE` — baseline parse-lint halt |
| 5 | `runPhase2_5.mjs:52`; `refine.mjs:781` | `HALT_ROUTING_UNCONFIRMED` — the ask-once decision gate (§1) |
| **6** | `runPhase2_5.mjs:207`; `refine.mjs:511` | **new** — required-consumption gate (this amendment) |

**The capability-discovery-proposed halt (Task 5) is deliberately NOT its own exit code.** It throws
a `CapabilityDiscoveryHalt` (`renderCapabilityDiscoveryHalt`, `capabilityDiscovery.mjs` — a typed
`Error` subclass since the 2026-07-17 final-whole-branch-review amendment below; a plain `Error`
before it) with no `.code` set, so it falls through to the code-1 default above — the same bucket as
a CLI usage error. This is a correct, verified reading of the code, not an omission this amendment is
flagging as a defect: a future reader who expects a dedicated code for it should not "fix" this
without weighing whether a new number is worth the churn. (The type exists for `instanceof` control
flow inside `refine.mjs`'s catch, not to mint a new exit code — see the 2026-07-17 final-whole-branch-
review amendment for why that distinction had to be load-bearing.)

**Discovery-proposal semantics (Task 5, new).** Before this plan, nothing ever searched for an
already-existing `capability-matrix` article — one could only be used if a human hand-wrote its slug
into the parity-map shard. `capabilityDiscovery.mjs` now scores every non-deprecated,
`capability-matrix`-tagged catalog entry's `title + tags` (never `search_text`, which is unbounded
body prose) against the decision's `legacy_reference`, using the overlap coefficient
(`countOverlap(reference, candidate) / min(|reference|, |candidate|)`, from
`strategy-knowledge/scripts/lib/tokenBagOverlap.mjs`'s `tokenize`/`countOverlap` — there is no
function literally named `tokenBagOverlap`; earlier plan drafts named one and it never existed).
Three independent, derived thresholds gate a proposal: a score `>= 0.75` (`CANDIDATE_SCORE_THRESHOLD`),
an absolute floor of `>= 3` corroborated tokens (`MIN_OVERLAP_TOKEN_COUNT` — the ratio alone
degenerates to pure containment on short references and produced 3 verified false positives at
round 1: "Metric Editor", "Column Axis", "Parity Report" against the real corpus, all score 1.00),
and a `>= 0.15` margin over the runner-up (`NEAR_TIE_MARGIN`, currently unreachable — the real
catalog has exactly one `capability-matrix` entry, so there is never a runner-up). A qualifying
candidate **proposes and halts** (`HALT_CAPABILITY_DISCOVERY_PROPOSED`) — it never auto-binds; a
fuzzy match silently installing a real `capability_reference_hash` is the exact failure the hash
exists to prevent. The halt fires only when no fetch generation exists yet on the run dir, so a
validated draft is never re-halted by discovery. It also never re-proposes a slug the shard is
already bound to (`mapEntry.capability_matrix` — the 2026-07-17 final-whole-branch-review amendment's
Minor 4 fix; see below), so only an explicit REJECT or a changed reference changes the proposal.

**"Proposes and halts" is unqualified above on purpose, and is now actually true on every leg —
it was NOT until the 2026-07-17 final-whole-branch-review amendment below.** Read that amendment
before assuming this halt behaves identically on `--refine`; for most of this plan's life it did not.

The halt's `NEXT_ACTION` is genuinely two-way and both directions are reachable (unlike the gate
described below): **ACCEPT** — re-declare with `capability_matrix=<slug>`, which
`decisionContext.mjs`'s `applyDeclaredDiscoveryAnswer` routes through `associateCapabilityArticle`
(`parityMapStore.mjs`'s sole association writer) in the same resolution the declaration lands in, no
second halt/resume cycle needed. **REJECT** — re-declare with `capability_matrix_rejected=<slug>`,
which persists to the shard as `capability_discovery_rejections: [{slug, reference_hash}]`, hash-bound
to the reference text so correcting `legacy_reference` later re-asks rather than silently inheriting
a stale rejection, and falls through to the remote-research lane. Round 1 shipped neither branch
working (a declaration omitting `capability_matrix` was documented to "fall through to research" but
did not — reproduced three consecutive identical halts against three identical re-declarations); both
are now real and each is pinned by a test.

**§7 amendment — fresh/refine symmetry, with the actual limit stated.** §7's shared
`finalizeSpineContract` pipeline is what makes the §3 widening above a one-place change rather than
two independent ones: a capability citation that fresh authoring would reject can never quietly
finalize through refine, on *this* gate, because both legs now evaluate the identical
`validateRequiredCapabilityConsumption` result and throw the identical `error.code = 6`. This is
narrower than "fresh and refine are now symmetric" stated unqualified — the legs still differ in
failure MODE on other diagnostics, and they differ via two *distinct* mechanisms that must not be
conflated:

- **Finalized re-entry** softens via `degradeV2`, which is `wasFinalized && rerunRequested`
  (`runPhase2_5.mjs:163`) and is consumed only by `enforceSpineValidation` (`runPhase2_5.mjs:365`).
  It degrades some v2 spine-shape diagnostics to warnings; fresh authoring hard-fails on them.
  This is a `runPhase2_5.mjs` mechanism — **`refine.mjs` never calls `enforceSpineValidation` at
  all**.
- **Refine** softens differently: on `capabilityErrors.length > 0` it retains the prior/stale spine
  wholesale (`refine.mjs:483-489`), with no v1/v2 error split involved.

The symmetry this amendment adds is scoped to the required-consumption gate alone.

**The three-strikes NEXT_ACTION lesson, recorded here because a future maintainer will be tempted to
re-add it.** The required-consumption halt's remedy text went through three shapes before landing on
one that is actually reachable on every leg it can fire on:

1. Round 1 (this Task): the thrown halt named `--resume` as a remedy alongside the re-declaration
   channel, inherited verbatim from the pre-existing fresh-only halt text.
2. Round 2 review caught that `--resume` is **inert on the finalized-re-entry leg**: once a spine
   exists on disk, `loadExistingSpineOrThrow` takes the `else` branch, and
   `decideSpineSiblingRefresh` (`sibling/provenance.mjs:140-142`) returns `'grandfather'` or
   `'reuse'` — never a re-dispatch — absent an explicit `FQPO_FORCE_SIBLING_FETCH`/refine signal,
   which a required-consumption failure never sets. So `--resume` re-ran the identical path and
   re-threw the identical halt forever on that leg. Round 2's fix split the `NEXT_ACTION` by leg,
   keeping `--resume` on the fresh leg only, reasoning that fresh's `if (!spine)` dispatch branch was
   "genuinely in play" there.
3. Round 3 review traced that reasoning and found it **also wrong**: whenever this gate CAN throw at
   all, a spine already exists on disk by construction (a true first-ever fresh run with no spine
   takes the dispatch branch and throws `OrchestratorSpawnSignal` before ever reaching this check —
   it never gets the chance to fire). So the fresh leg takes the identical `else` /
   `decideSpineSiblingRefresh` path as the finalized-re-entry leg every single time this halt is
   reachable, and `--resume` is inert there too. The fix collapsed the per-leg split back into one
   constant (`REQUIRED_CONSUMPTION_NEXT_ACTION`) that never names `--resume` on either leg — only
   the re-declaration channel, the one remedy proven by test to clear the halt on every leg it fires
   on.

This is the same bug shape (a halt naming a `NEXT_ACTION` that cannot actually clear it) that also
hit the original pre-plan permanent wedge and Task 5's discovery halt (driven three times, halted
three times, before its confirm/reject channel existed). **The general rule this plan's whole history
argues for: a halt's `NEXT_ACTION` must be traced through the actual control-flow branch it will hit,
not inferred from what "should" happen next — and that trace should be a test, not a comment,
wherever one is feasible.** If a future change reintroduces `--resume` to this halt's text "to be
helpful," re-read this amendment first; the mechanism that makes it inert has not changed.

## Amendment (2026-07-17, `docs/2026-07-17-capability-evidence-acquisition/plan.md`, Task 8 close-out) — verified live status: §4's fetch lane still produces no grounded evidence for a typical reference; blocker #4 remains OPEN

This amendment exists because every other amendment above describes a lane that now *works
correctly by design*, and a reader could reasonably infer from that — wrongly — that the lane now
*produces evidence in practice*. It does not, and this is the single most important fact in this
document for an operator to know before relying on it.

`npm run canary:capability-fetch` (the live, non-eval, non-`npm test` production-path canary named in
§4's design and Item 5.6) was run against real Tavily, Confluence, and HTTP services on 2026-07-17.
**Result: exit 1, `CANARY_NO_GROUNDED_ARTIFACT`.** The plan's own verification table asserted the
canary must exit 0 with at least one hash-verified grounding artifact; it does not, so §4's remote
capability-evidence acquisition path is not resolved by this plan, only made **correct where it does
run** and **diagnosable when it refuses**.

What is verified working:
- **Tavily discovery** — `ok`, hash-verified excerpt artifact.
- **Allow-listed HTTP hydration** — works against at least one real host: `community.strategy.com`
  returned 317060 bytes of `text/html`, hash-verified.

What does not ground evidence, and why each is either by design or an environmental fact this plan
cannot fix by writing more code:
- **Confluence** returns `reason=ambiguous` with 25 candidate page ids for the canary's fixed,
  realistic query. This is the intended §3/Task 2 contract (`classifyPageIdCandidates`: more than one
  hit is *always* ambiguous, never ranked or guessed among) working exactly as designed — but the
  practical consequence is that Confluence contributes **zero** evidence for an ordinary full-text
  reference, not just for this one query, because a broad wiki full-text search returning many hits
  is the norm, not the exception.
- **The product-docs host resolves to a private address** under this corporate network's
  split-horizon DNS (`10.13.65.105` observed for `www2.strategy.com`), so
  `capabilityHttpFetch.mjs`'s SSRF guard correctly refuses with `CAPABILITY_FETCH_PRIVATE_ADDRESS`.
  **This is not a bug and must not be weakened** — the guard is doing exactly its job; the fact that
  its job blocks a legitimate internal document is a network-topology fact external to this codebase.
- **`www2.microstrategy.com` (the host Task 3's allowlist widening specifically targeted) 302-redirects
  to `www2.strategy.com`** (MicroStrategy's product rebrand to Strategy) — and
  `capabilityHttpFetch.mjs`'s per-hop redirect guard re-validates every redirect target's origin
  against only the origin of the URL that was **originally requested** (`allowOrigins: [hostOrigin]`
  in `capabilityFetchRunner.mjs`'s `runHttpAdapters`), never the general
  `['strategy.com', 'microstrategy.com']` allowlist. So a redirect from `microstrategy.com` to
  `strategy.com` is refused (`CAPABILITY_FETCH_ORIGIN_DISALLOWED`) even though both hostnames are
  independently allow-listed — **Task 3's widening does not unlock the docs it was written for**,
  because the redirect-confinement guard (correctly, for SSRF-prevention purposes) does not consult
  the allowlist on a redirect hop, only the initiating origin. Operator decision on this: instrument
  and document only; do not change the redirect-confinement policy, since loosening it to "any
  allow-listed origin" would reopen exactly the open-redirect-to-anywhere-allowlisted class of risk
  `capabilityHttpFetch.mjs`'s module header describes as the reason per-hop validation exists at all.

  > **AMENDMENT (2026-07-20) — the decision above was REVERSED by PR #369 (`a7183597`, Step 2).**
  > The "instrument only" call was made when the risk was stated as
  > "open-redirect-to-anywhere-allowlisted". That framing turned out to overstate the exposure, so
  > the widening shipped after all, filed as [#364](https://github.com/xuyin_mstr/qa-skills/issues/364).
  > `runHttpAdapters` now passes a second parameter, `allowOriginSuffixes` — the full configured
  > allowlist — alongside the exact `[hostOrigin]`, so an allowlisted→allowlisted redirect is
  > followed (`capabilityFetchRunner.mjs:429-435`).
  >
  > Why the risk is contained, and why "anywhere-allowlisted" was the wrong description:
  > - The suffix matcher (`capabilityHttpFetch.mjs:69-75`) is **dot-boundary anchored** —
  >   `host === s || host.endsWith('.' + s)` — so `evil-microstrategy.com`,
  >   `microstrategy.com.evil.tld`, and `notmicrostrategy.com` are all refused. Pinned by
  >   `capabilityFetchRunner.test.mjs:255-263`.
  > - Per-hop validation is **unchanged and still runs on every hop**. `runFetchChain` fetches with
  >   `redirect: 'manual'` and re-enters its loop with the new URL, re-running both
  >   `validateUrlForFetch` and `validateResolvedAddress` before each request. A chain
  >   `microstrategy.com → (open redirect) → evil.com` is therefore still refused *at the next hop,
  >   before any fetch* — asserted by `capabilityHttpFetch.test.mjs:153-179` (`evilWasFetched === false`).
  > - So the widening changes **which allowlisted hosts a redirect may reach**, not whether a redirect
  >   can escape the allowlist. It cannot. The residual exposure is narrower than the original wording
  >   implied: an attacker holding a subdomain of `strategy.com`/`microstrategy.com` (i.e. subdomain
  >   takeover) can receive a redirect from another allowlisted host — a pre-existing property of the
  >   suffix-based allowlist itself, not something this change introduced.
  >
  > The SSRF guard, the private-address refusal, and the https/port/credential/IP-literal checks are
  > all untouched. The bullet above is retained rather than deleted so the reasoning trail survives —
  > but it describes **superseded** behaviour, and #364 should not be re-filed against it.
- **The canary does not load `.env`.** `runCanaryCapabilityFetch` reads `process.env` directly and
  never calls `lib/env.mjs`'s exported `loadDotenv` (unlike `notify.mjs` and
  `sibling/confluenceDeps.mjs`, which do). Running `npm run canary:capability-fetch` in a shell that
  has not separately sourced `.env` reports `CANARY_SKIPPED: TAVILY_API_KEY not set` even when a real
  key is present in `.env`. Workaround: `set -a; . ./.env; set +a; npm run canary:capability-fetch`.
  Documented here as a known gap; fixing it is a behavior change out of this docs-only task's scope.

  > **AMENDMENT (2026-07-20) — FIXED by PR #369 (`a7183597`, Step 1); filed as
  > [#366](https://github.com/xuyin_mstr/qa-skills/issues/366).** The canary now calls
  > `loadCanaryEnv()` (`canary-capability-fetch.mjs:210`) from its main guard before the
  > `TAVILY_API_KEY` gate. `mergeConfig(processEnv, loadDotenv())` layers `.env` **under** real
  > environment variables (`lib/env.mjs:7-15`), so an explicitly-set var still wins and a genuine
  > absence still exits 2. `loadDotenv` resolves against the **main-worktree root**, so the shared
  > gitignored `.env` is reachable from a linked worktree too. The `set -a; . ./.env` workaround
  > above is no longer needed. Precedence is pinned offline by
  > `canaryCapabilityFetch.test.mjs:78-92` via an injectable `load`.

**Practical consequence for an operator running a real feature:** a `required` decision whose only
available evidence lives in Confluence (ambiguous full-text) or behind this network's private-DNS
product-docs host will still halt on the exit-6 required-consumption gate, correctly. The gate's
`NEXT_ACTION` names the only two reachable remedies: supply the evidence some other way (a public
mirror already on the allowlist, or a manually authored/promoted local `capability-matrix` article),
or honestly re-declare `capability_applicability=not-applicable`. There is no flag, in this plan or
any prior one, that makes the fetch lane "try harder" against a host it cannot reach.

## Amendment (2026-07-17, final whole-branch review) — the discovery halt was silently swallowed on `--refine`; this is the FOURTH occurrence of the "halt whose NEXT_ACTION cannot be followed" bug shape

This is the same bug class named in the Task 5/6 amendment above — a halt whose remedy cannot
actually be followed on the leg it fires on — occurring a **fourth** time, and the first time by
**not firing at all** rather than by naming an inert command. Every prior occurrence (the original
pre-plan permanent wedge; Task 5's own discovery halt, driven three times by a reviewer, halted three
times, before its confirm/reject channel existed; Task 6's three-round `--resume` saga) was found by
**reproducing** it, never by reasoning about the code in the abstract. This one is no different — it
was reproduced (both as a targeted vitest subprocess test and as a `phase2_5-integration` scenario
regression) before being fixed, and the reproduction is preserved in both places as a permanent
regression pin.

**The defect.** `ensureCapabilityEvidence.mjs`'s discovery-halt throw site
(`capabilityDiscovery.mjs`'s `renderCapabilityDiscoveryHalt` output) used to be an ordinary `Error`.
`refine.mjs`'s `prepareRefineCapabilityEvidence` wraps `ensureCapabilityEvidence` in a try/catch whose
own header says only GENUINE FAILURES degrade — but its catch re-threw only `OrchestratorSpawnSignal`
(the dispatch-suspend control-flow throw), so an ordinary `Error` discovery halt fell into the same
`console.warn('[refine] CAPABILITY_EVIDENCE_PREPARE_FAILED: ...')` degrade branch as a real
`CAPABILITY_FETCH_FAILED`. The round then proceeded as though nothing had happened — reproduced
concretely: it fell through to `resolveRefineSpine`'s `requiredConsumption` gate (exit code 6, this
amendment's own §3), whose `NEXT_ACTION` tells the operator to re-declare
`capability_applicability=not-applicable` — **verbatim the one thing the swallowed halt's own text
says never to do** ("Do NOT declare not-applicable to escape a wrong candidate... it would gate off
the capability lane entirely"). An operator who trusted the terminating error's instruction would
silently disable legacy research for a feature whose capability article had just been **found and
proposed at score 1.00 in that same run** — precisely the silent evidence loss §3's required-
consumption gate exists to prevent, caused by the tool's own printed advice.

This also falsified two shipped doc claims (this ADR's own §5 discovery-semantics paragraph above,
and `SKILL.md`'s "Discovery — proposes, never binds" section) — both said a qualifying candidate
"proposes and halts," unqualified. It was never true on `--refine`.

**No existing test or benchmark scenario covered discovery on the refine leg.** Every
`HALT_CAPABILITY_DISCOVERY_PROPOSED` hit (unit tests, `phase2_5-integration` scenario 20) drove
`ensureCapabilityEvidence` directly or through `runPhase2_5` — the fresh leg, where this catch does
not exist. The gap was structural, not a missed edge case: it lived exactly at the boundary between
Task 5 (which built the halt, fresh-leg-tested) and Task 6 (which hardened `refine.mjs`'s required-
consumption gate, never touching this unrelated pre-existing catch) — a boundary no single task's
review could see, because neither task's diff, read alone, contains the bug.

**The fix — a misclassification fix, not a policy change.** `capabilityDiscovery.mjs` now exports
`CapabilityDiscoveryHalt`, an `Error` subclass with no `.code` (deliberately — see the exit-code table
note above; this stays in the generic exit-1 bucket on every leg, matching the pre-fix behavior on the
one leg where it already worked). `ensureCapabilityEvidence.mjs` throws that type instead of a plain
`Error`. `refine.mjs`'s catch re-throws `error instanceof OrchestratorSpawnSignal ||
error instanceof CapabilityDiscoveryHalt` — everything else still degrades exactly as before. **The
degrade-catch's policy for genuine failures (`CAPABILITY_EVIDENCE_PREPARE_FAILED`) was deliberately
NOT restructured or weakened** — Tasks 2, 4, and 6 each left it alone on purpose, and this fix
respects that: it corrects what counts as a failure (a halt is a control-flow ASK, not one), not what
happens to failures.

**The halt's `NEXT_ACTION` is now leg-aware, verified rather than assumed.** `run.sh`'s `--refine
<KEY>` branch (`scripts/run.sh`) is a separate CLI verb with its own flag parser
(`--allow-provisional-ux`, `--feature-type`, unknown-flag error) that has **no `--resume` option at
all** — it is mutually exclusive with the phase-pipeline branch that owns `--resume`. Telling a
`--refine` operator "then `--resume`" is a `NEXT_ACTION` that cannot be followed — the same bug class
as the defect this whole amendment describes, just relocated into the remedy text instead of the
propagation path. `renderCapabilityDiscoveryHalt` now takes a `mode` (`'fresh' | 'refine'`, threaded
through from `ensureCapabilityEvidence`'s existing `mode` param, which both callers already pass) and
renders `--refine <KEY>` as the re-entry command on the refine leg, `--resume` on fresh (the
pre-existing, correct wording, unchanged when `mode` is omitted).

**Verification (both are permanent regression pins, not a one-time manual repro):**
- `skills/qa-plan-orchestrator/scripts/test/refine.capabilityDiscoveryHalt.test.mjs` — a genuine
  subprocess smoke test (`spawnSync` against the real `refine.mjs` CLI entry, mirroring
  `refine.pendingReviewNotice.test.mjs`'s established pattern) proving the halt propagates (non-zero
  exit, `HALT_CAPABILITY_DISCOVERY_PROPOSED` in the output, `CAPABILITY_EVIDENCE_PREPARE_FAILED`
  absent) and names `--refine <KEY>`, never `--resume`.
- `benchmarks/phase2_5-integration/scenarios/scenario20_capability_discovery_propose_confirm.mjs`
  gained a fourth "half" (`refineHalf`) exercising the identical proposal through `runRefine` directly
  (in-process, the suite's established `F.runCaptured`/`F.withProcessEnv` technique), asserting the
  same properties at the benchmark-gate level. Reverting the fix (verified by the author, not merely
  asserted) drops this scenario to a documented, exact failure: `20/21 scenarios passed`, with the
  failure message reading `THE bug: the halt must NOT be demoted to a degrade warning, got warns:
  ["[refine] CAPABILITY_EVIDENCE_PREPARE_FAILED: HALT_CAPABILITY_DISCOVERY_PROPOSED..."]` — the swallow,
  caught in the act.

**Two minor findings closed in the same review, unrelated to the Critical fix above:**
- `scripts/canary-capability-fetch.mjs`'s header comment described Confluence discovery as "the real
  Confluence find->export adapter when a `confluence` CLI is configured" — stale since Task 2 moved
  discovery off the `confluence` CLI subprocess entirely onto the sanctioned `searchPages` REST read
  client (credentials resolved from env/.env/`~/.confluence-cli/config.json`, never a CLI). Corrected
  in place; the receipt's `tool: confluence-export` label is a legacy name for this leg's OUTPUT, not
  evidence a CLI is invoked.
- `capabilityDiscovery.mjs`'s `scoreCapabilityCandidates` filtered an operator's `rejectedSlugs` but
  never consulted `mapEntry.capability_matrix` — the slug the shard is ALREADY bound to. A new
  `excludedSlugsFor` helper unions both exclusion sets; discovery now never re-proposes a slug a
  feature is already bound to, closing a narrow (catalog/disk-drift-only) but real repeating-halt
  shape where ACCEPT would have been a no-op forever. Pinned by two new tests in
  `capabilityDiscovery.test.mjs`.

**What this amendment does NOT change:** the discovery scorer's thresholds, the fetch adapters, the
HTTP allowlist, the `FQPO_ENABLE_CAPABILITY_FETCH` default/predicate, or anything keyed on
`feature_type` rather than `capability_applicability` (§2). `associateCapabilityArticle` remains the
sole association writer; nothing here auto-binds or fabricates a `capability_reference_hash`.

## Amendment (2026-07-18, `docs/2026-07-18-capability-fetch-reach-fixes/plan.md`) — blocker #4 RESOLVED: the fetch lane now grounds; §4's origin/private-address anchor deliberately disabled by default for this operator lane (risk accepted, flag-gated)

The 2026-07-17 close-out amendment above recorded blocker #4 as OPEN and stated the SSRF
private-address guard "is not a bug and must not be weakened." **The operator has since decided
otherwise (2026-07-18, via AskUserQuestion), and this amendment records that reversal as a
deliberate, risk-accepted change** — the two amendments must be read together.

**What changed (Steps 1–5 of the 2026-07-18 plan):**

- **§4's origin/private-address anchor is now flag-gated and default-permissive for this lane.**
  `FQPO_CAPABILITY_FETCH_ALLOW_ALL_ORIGINS` (default **on**; off-synonyms `0|false|no|off|n|''`
  restore strict) bypasses the origin allowlist **and** the private-address rejection in
  `runHttpAdapters`. The reason the 2026-07-17 amendment named as unfixable-by-code — the product
  docs host resolving to a private `10.13.65.105` under corporate split-horizon DNS — is exactly
  what this unlocks: a permissive fetch of that host now succeeds. Every OTHER SSRF cap stays
  enforced regardless of the flag: https-only, no URL credentials, no non-standard ports, no
  IP-literal hosts, the per-hop redirect budget, the byte cap, and the content-type allowlist.
  **Residual risk accepted:** on a permissive run the lane will fetch any https host a
  Tavily/Confluence result points at, including private-resolving ones — acceptable because (a)
  the lane only runs for a `required` decision an operator opted into, (b) the fetched bytes are
  UNTRUSTED DATA the tool-less draft agent cannot execute (§4's "no forger in reach" is unchanged),
  and (c) the off-switch restores the strict posture in one env var.

- **#364 (redirect-scope) fixed for strict mode.** The per-hop guard previously confined redirects
  to `[hostOrigin]`, so an allowlisted→allowlisted redirect across the microstrategy.com→strategy.com
  rebrand was refused. Strict mode now passes the configured domain **suffixes** to the guard
  (`allowOriginSuffixes`), so such a redirect is followed. Permissive mode moots this (no origin
  check at all).

- **Confluence multi-hit is a grounding SUCCESS path (§3 contract evolved).** `>1` hit is no longer
  a hard `error`. `classifyConfluenceFind` returns `ambiguous` carrying the full `{id,title,excerpt}`
  hit list; an injected `summarize` seam selects up to K (1–3, ceiling 10), the runner exports the
  picks as audit-only `confluence-candidate`s and writes ONE `confluence-summary` — a NEW grounding
  tool (`GROUNDING_TOOLS`), authored by a zero-tool response-only agent, **written and hashed by the
  runner** (the ADR 0025 §4 trust anchor is preserved: bytes are written by the runner, never the
  agent). With no summarizer wired, a multi-hit degrades to an audit-only `ambiguous` receipt — still
  a strict improvement over the old hard error.

- **#362/#363 remedy fixes.** The two spine-`INVALID` halts and the prompt-render failure now name
  reachable actions (delete the spine to re-dispatch; fix the named reachability failure from the
  receipt `reason`/`http_status`) instead of "repair the machine-owned manifest by hand." A new typed
  `CAPABILITY_FETCH_NO_GROUNDING_EVIDENCE` failure distinguishes "every grounding leg failed" from a
  genuine prompt-budget overflow.

**Verified live (2026-07-18).** A real fetch for `MicroStrategy Web History List subscription` under
the permissive default grounded multiple `www2.strategy.com/producthelp/.../history_list_subscription.htm`
docs (200, `text/html`, hash-verified) — the exact host the 2026-07-17 canary refused. That grounded
generation is captured, curated, and committed as the `eval:capability-acquisition` fixture
(`benchmarks/capability-acquisition/fixtures/BCIN-8194/`); the eval replays it fully offline and
asserts a grounded article. **Blocker #4 is resolved for BCIN-8194.**

**What this amendment does NOT change:** §4's "no forger in reach" trust model (still no receipt
signing; the draft agent is still tool-less), §2's `capability_applicability`-keyed gate, the
`FQPO_ENABLE_CAPABILITY_FETCH` default/predicate (already default-on since 2026-07-17 Task 4), or the
required-consumption exit-6 gate. The live summarizer *dispatch* (production Agent spawn) is deferred:
the repo has no synchronous agent call, and permissive HTTP already grounds BCIN-8194, so the
summarizer is a second grounding path whose live wiring is not the exit-gate dependency.

## Amendment (2026-07-18b) — the Confluence multi-hit summarizer is now LIVE-DISPATCHED and the phase WAITS for it

The amendment above deferred the summarizer's live dispatch ("the repo has no synchronous agent
call... the summarizer is a second grounding path whose live wiring is not the exit-gate
dependency"). **This amendment reverses that deferral by operator request:** on a Confluence
multi-hit the phase now dispatches `qa-capability-summarizer` for real and **blocks until it
finishes** before it can advance to the next stage, rather than degrading to an audit-only
`ambiguous` receipt and leaning on HTTP to ground. The two amendments must be read together — this
one supersedes the "deferred" clause and nothing else in it.

**Mechanism (no new dispatch model).** The runner's `summarize` seam already existed and already
`await`s `select` → export candidates → `summarize`; the only missing piece was a production object
that fills those two methods. `makeConfluenceSummarizer` (`capabilityConfluenceSummarizer.mjs`)
supplies it, backed by `runSingleAgent`, and is threaded into `ensureCapabilityEvidence` at the two
entry points (`runPhase2_5.mjs`'s `prepareCapabilityEvidence`, `refine.mjs`'s
`prepareRefineCapabilityEvidence`) exactly as `execFile` / `confluenceConfig` already are — as DATA
resolved only at the opt-in edge, never inside the library. Under `SPAWN_BRIDGE=orchestrator` each
method throws `OrchestratorSpawnSignal` on first entry (the orchestrator spawns the agent, writes the
output, re-enters via `--resume`) and returns the cached output on resume. **This IS the "wait then
advance" the operator asked for:** the throw unwinds the fetch, the orchestrator runs the summarizer
to completion, and only the resumed run proceeds. It is the same throw→spawn→resume protocol the
draft-resolver and spine-resolver already use.

**Ordering / cost.** `runConfluenceAdapter` runs first in `runCapabilityFetch` and the manifest is
written only at the end, so the two summarizer spawn cycles (select, then summarize) abort the fetch
*before* the Tavily/HTTP legs run and *before* any manifest is sealed. Each `--resume` therefore
cleanly re-enters the fetch (`!existing.present` stays true) and picks up cached agent outputs;
Tavily/HTTP run exactly once, on the final resume. The Confluence search + candidate exports re-run a
few times — accepted, and only on the ambiguous path.

**The load-bearing invariant this adds: a spawn signal is control flow, not a summarizer failure.**
The seam's best-effort `try/catch` (degrade select→`[]` / summary→`null`) and
`ensureCapabilityEvidence`'s fetch `try/catch` (degrade to `unreachable`/`CAPABILITY_FETCH_FAILED`)
now **re-throw** `OrchestratorSpawnSignal` before degrading — otherwise they would swallow the
hand-off and the summarizer would never spawn. `refine.mjs`'s own catch already held this invariant
for the spine/draft dispatch; this extends it to the two new swallow points. Genuine summarizer
failures (selects nothing, every candidate export fails, empty summary) still degrade best-effort
per the operator's decision: the summarizer is an *added* grounding path, never a new hard-fail, so a
multi-hit that the summarizer can't ground falls through to HTTP grounding or the pre-existing
no-grounding gate.

**What this amendment does NOT change:** §4's "no forger in reach" trust model — the summarizer is
still tool-less (`.claude`/`.github/agents/qa-capability-summarizer.agent.md`, now pinned live by
`capabilitySummarizerAgentContract.test.mjs`) and the **runner**, not the agent, still writes and
hashes the `confluence-summary` grounding receipt; the required-consumption exit-6 gate; the
`FQPO_ENABLE_CAPABILITY_FETCH` opt-in (the summarizer only engages when a real `confluenceConfig` is
resolved AND the search is a multi-hit — inert by default and on single/zero-hit references). Proven
end-to-end offline by `capabilityConfluenceSummarizerResume.test.mjs`, which hand-plays the
orchestrator across both spawn cycles and asserts the run reaches `fetch-prepared` grounded by the
summary. The remaining gap is the same one every amendment on this lane carries: a full live
multi-agent run under the production bridge (the offline resume test is the committed stand-in).

## Amendment (2026-07-19, drift remediation) — the capability-fetch lane is DEFAULT-ON; the summarizer's inertness is conditional, not a default

The 2026-07-18b amendment above closes its "does NOT change" paragraph by naming
"the `FQPO_ENABLE_CAPABILITY_FETCH` opt-in (the summarizer only engages when a real
`confluenceConfig` is resolved AND the search is a multi-hit — inert by default and on single/zero-hit
references)." Two words in that sentence are stale, and they contradict the amendment immediately
before it, which correctly records the flag as "already default-on since 2026-07-17 Task 4." The
original sentence is left in place as history; this amendment is the correction.

- **`FQPO_ENABLE_CAPABILITY_FETCH` is default-on, not opt-in.** With the variable unset the lane
  RUNS. What exists is an opt-**out** predicate (`0 | false | no | off | n | ""`, case-insensitive
  and trimmed), and it is deliberately fail-safe rather than symmetric: an unrecognized value
  throws instead of resolving to live. Calling this an opt-in inverts the default a reader would
  configure against, which is why it is corrected here rather than left to context.
- **The summarizer is inert only in bounded, nameable cases** — when the lane is disabled, when
  Confluence credentials cannot be resolved, or when the reference is not a multi-hit search
  (single- and zero-hit references ground by other means). "Inert by default" is wrong: on a
  default configuration with credentials present and a multi-hit reference, it engages.
- **Both production legs wire the live summarizer.** Phase 2.5 on a fresh authoring run and the
  `--refine` leg both dispatch `qa-capability-summarizer` for real and block until it finishes.
  Neither degrades to an audit-only `ambiguous` receipt, which is what the "deferred" clause the
  2026-07-18b amendment superseded used to describe.

**What this amendment does NOT change:** §4's "no forger in reach" trust model — the summarizer
remains tool-less and the runner, not the agent, still writes and hashes the `confluence-summary`
grounding receipt; the required-consumption exit-6 gate; and, explicitly, the **risk-accepted
permissive-origin decision** recorded in the 2026-07-18 amendment
(`FQPO_CAPABILITY_FETCH_ALLOW_ALL_ORIGINS` default-on for this operator lane). That trade-off stands
as decided; nothing here reopens it.

**Scope note.** This is a documentation correction. No production behavior changed: the lane has
been default-on since Task 4 and the summarizer live-dispatched since 2026-07-18b. Only this ADR's
description of them is corrected.
