# Feature-type routing decides by evidence reliability, not rule-fired; a committed parity-map is the durable high-confidence source

> **Status: SUPERSEDED by [ADR 0025](0025-ask-once-feature-decisions-and-capability-applicability.md) (2026-07-16).**
> The reliability-tier routing below is reverted in full: T2 (typed Jira parity link) and T3
> (keyword heuristic) are deleted along with all inference. Feature decisions are now ask-once
> from the operator declaration channel or the persisted parity-map shard only — a two-field model
> (`feature_type` descriptive, `capability_applicability` deciding). The committed parity-map and
> its ask-once/back-test purpose survive, but as **per-feature shards** (`references/parity-map/<KEY>.json`),
> not a single file. Read 0025 for the current model; the rationale below is retained for history.

The phase-2.5 spine resolver classifies a feature as `parity-port | enhancement | net-new`
(which selects its sources — parity → legacy capability matrix from KB/community). The
decision is deterministic and made by an **ordered evidence hierarchy keyed to the
*reliability* of each signal, not to whether a rule merely fired**: a keyword can fire and be
wrong. A run auto-decides on the highest tier that yields a value and **prompts the operator
only when the best available signal is T3**. Tiers, highest-confidence first:

- **T0 — operator declaration** in the run invocation (original prompt text) or
  `--feature-type`. Three shapes, captured verbatim: `"parity of <surface>"`
  (Workstation / desktop / BI Web / old Web) → `parity-port`, storing the named surface as
  `legacy_reference`; `"enhancement"` → `enhancement`; `"new feature"` → `net-new`. Recorded
  `source: operator-invocation`. **Authoritative — suppresses the prompt.**
- **T1 — parity-map hit.** `references/parity-map.json` maps
  `feature_key → {feature_type, legacy_reference}`, seeded by prior T0/prompt answers. A hit
  decides immediately and suppresses the prompt.
- **T2 — structured Jira parity link.** A *typed* issue link of a parity kind
  (`replaces` / `clones` / a custom parity type). Reliable when present; auto-decides.
- **T3 — keyword/label heuristic. LOW; NEVER auto-decides.** Title/description/label tokens
  only seed the *pre-filled default* offered to the operator. Interactive run → **prompt** to
  confirm/correct; non-interactive run → emit `feature_type` with `type_unconfirmed: true`
  plus the existing PROVISIONAL / Assumptions nag, resolvable later via `--feature-type` or
  `--refine`. There is **no silent `net-new` default.**

Every resolution (T0 and T3-answered alike) is **persisted at finalize (phase 7)** into
`parity-map.json` and `coverage_spine.json` (`feature_type`, `legacy_reference`, `source`,
quoted evidence). Because T0 outranks T1, a fresh declaration always overrides and rewrites a
stale map entry — the cache can never trap a wrong value. The agent never decides; the
operator does, directly (T0) or by prior record (T1).

## Why reliability-tiers, not the original ordered rule table

The superseded design was "Jira issue-link types first (full-parity/replaces → parity-port,
e.g. BCIN-8337 → BCIN-7389), then title/label keywords, default `net-new`." Verified against
the live ticket on 2026-07-10, that model **fails on its own flagship example**: BCIN-8337 has
**zero** Jira issue links, no textual `7389`/parity reference in title, description, or its 8
comments, and a description that says *"2 enhancements in the advanced sort capability."* So
the issue-link tier never fires, and the keyword tier **confidently misroutes the canonical
parity-port to `enhancement`** — dropping the legacy capability matrix and reproducing the
exact coverage gap this whole design exists to close. A confidence gate keyed on "did a rule
fire" would *not* prompt (a keyword fired), making the misroute silent — the same
silent-degrade failure mode §1.2 removes for Figma. Keying confidence to signal *reliability*
(structured/declared = high; keyword = a guess) is what makes the gate honest: the guess tier
must ask, never assert.

## Why a committed parity-map (not prompt-every-run, not flag-only)

Parity relationships in this Jira are **domain knowledge that lives in a QA engineer's head**,
not in any machine-readable field (BCIN-8337 proves the norm). The operator's answer is
therefore the *only* structured record of "8337 is a full-parity port of 7389" that will ever
exist. Prompt-and-forget re-prompts the same feature forever and accretes nothing, leaving
back-testing impossible. Persisting each answer into a committed map instead:

- converts a one-time T3 prompt into a permanent T1 auto-decide (the Stage-B-byproduct
  pattern — the map *is* the byproduct);
- **manufactures the labels Jira never had**, making feature-type detection back-testable as
  `classify(evidence) == recorded_label` over the accumulated map (spec §8.1) — no upfront
  0_Feature hand-labeling project;
- reuses the proven shape of [ADR 0009](0009-committed-env-keyed-object-inventory-populated-by-browser-scan.md):
  a committed, in-repo artifact seeded by an operation and queried deterministically
  thereafter.

## Consequences

- **Parity detection is prompt-primary until the map fills.** For a genuine parity-port with
  no typed link and no map entry, T3 is the best signal, so the resolver prompts (or nags,
  headless). This is expected — parity is not machine-derivable here — and each prompt pays
  down the next run.
- **The map is a new committed artifact with a single owner.** `references/parity-map.json` is
  written only by the spine resolver at finalize; `--refine` may update it when a late
  declaration arrives. Merge conflicts are per-`feature_key` and trivially resolvable.
- **Headless runs never misroute silently.** No interactive session → high tiers still
  auto-decide; a T3-only feature emits `type_unconfirmed` + nag rather than a confident wrong
  label.
- **Back-test corpus grows monotonically.** Every real run with an operator touch adds one
  labeled example; the `classify(evidence) != recorded_label` miss set is the calibration
  signal for hardening T2/T3 rules — which are only ever tightened *against accumulated
  labels*, never by guessing a stronger keyword rule.
- **`--feature-type` remains the manual override** and is just the explicit form of a T0
  declaration.

Full design: `docs/superpowers/specs/2026-07-10-qa-plan-orchestrator-structural-coverage-design.md` §2, §8.1;
glossary: `CONTEXT.md` — "Feature-type routing", "Parity-map".
