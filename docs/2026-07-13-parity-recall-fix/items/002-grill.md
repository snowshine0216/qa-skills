Verdict: PASS

Subagent: opus
Questions resolved: 9 (RD-Q1…RD-Q9)
Spec refined: docs/2026-07-13-parity-recall-fix/items/002-spec.md — 3 misleading clauses struck (criteria 3,
8, 11) + `## Resolved decisions` appended. No unresolvable contradiction with any load-bearing ADR/code;
FAIL was not warranted.

# Docs touched (SHAs filled by the grill commit `grill(002): refine spec + sync docs`)

- CONTEXT.md — +6 glossary terms under "### Spine completeness contract (item 002)": Spine completeness
  contract, Taxonomy axis coverage, Taxonomy disposition, Source accounting, Parity evidence gate, Spine
  contract version. Extends item 001's 6 terms; no duplication.
- docs/adr/0020-spine-contract-version-stamp-and-grandfathering.md — NEW. The `spine_contract_version` stamp
  gates v2 enforcement; unstamped spines grandfather. Passed the three-of-three bar honestly: hard-to-reverse
  (versioned validation/score semantics, per ADR 0013/0018 precedent), surprising (why key on finalize-state
  not on the dispatch branch; why refine is exempt), real trade-off (hard-fail-all vs grandfather; stamp-on-
  dispatch vs stamp-on-`!wasFinalized`). Continues numbering after 0019.
- docs/2026-07-13-parity-recall-fix/items/002-spec.md — refined in place (strike-through + Resolved decisions;
  nothing deleted).

# Verification performed (spec cited line numbers — all confirmed)

- `validateSpineShape` call site `runPhase2_5.mjs:112`, definition `:172`.
- `refine.mjs:515` = `if (!validateSpineShape(sanitized).ok) return { refreshed:false, status:'stale' }`.
- Sibling `_fetch.json` manifest shape `{ outcome: used|empty|unreachable, reason, filter, count, ... }`
  (`siblingPlanFetch.mjs`; `used` only when `exported.length >= 1`).
- `resolveCapabilityMatrixPaths` resolves the `capability_matrix` slug → `knowledge/domain/<slug>.md`;
  `expandPerAxisDimensions` builds per-axis ids as `${stanza.id}-${axis}`.
- `SPINE_DISPOSITION_KEYS = ['unconfirmed','out-of-scope','deferred']`; `TAXONOMY_AXES` = the 6 kebab axes.
- Agent mirrors `.github/` vs `.claude/qa-spine-resolver.agent.md` byte-identical (5903 B).
- No existing consumer of `source_accounting` / `taxonomy_dispositions` (clean additive surface).

# Resolved decisions (Q / A / Rationale / Doc impact)

- **RD-Q1 — module placement of the new pure logic.** *A:* a new pure sibling `spineCompletenessContract.mjs`
  holds the constants + `deriveSourceAccounting` + taxonomy parse + normalized-coverage + v2 checks;
  `validateSpineShape` stays exported from `runPhase2_5.mjs` and delegates. *Rationale:* runPhase2_5.mjs is
  already 194 lines; §14 <200-line/pure-helper rule; refine.mjs's import path must not move. *Doc:* spec H-lane.

- **RD-Q2 — `platform-leg` mechanical coverage.** *Catch:* platform legs live in `platform_matrix[].token`
  (segment "Library"), not `dimensions[]`, so criterion 3's literal "dimension shares a value" could never
  cover the axis — contradicting Non-goal §162. *A:* coverage value pool = normalized union of
  `dimensions[].values` ∪ `-`-split `platform_matrix[].token` segments. *Doc:* criterion 3 struck+corrected;
  CONTEXT "Taxonomy axis coverage".

- **RD-Q3 — taxonomy-value parser join.** *Catch:* the reference file is a prose-heading table with no kebab
  ids and no existing parser; it must stay editable without code. *A:* parse the table, join each
  `TAXONOMY_AXES` id by normalized heading match (lowercase, strip non-alnum, strip one trailing plural `s`);
  any of the 6 failing to resolve to exactly one row → hard error. *Rejected:* positional join; hardcoded
  id→heading map. *Doc:* criterion 3 / Constraints.

- **RD-Q4 — base-id↔stanza-id match predicate (OQ-7).** *A:* `dim.id === stanza.id` OR `dim.id` ∈
  `{ ${stanza.id}-${axis} : axis ∈ stanza.axes }`, reconstructed exactly as `expandPerAxisDimensions` builds
  `perAxisIds` (no naive last-hyphen split; no false-positive prefix match). *Doc:* criterion 7.

- **RD-Q5 — when the v2 stamp is applied (OQ-5).** *Catch:* the dominant `--resume` flow reloads the written
  spine and skips the `if(!spine)` dispatch branch, so "stamp on dispatch" misses it; criterion 11's "never
  onto a loaded existing spine" wrongly excludes that resume spine. *A:* key `freshAuthoring` on `!wasFinalized`
  — first run + `--resume` stamp; a `wasFinalized && rerunRequested` re-entry grandfathers the loaded pre-002
  spine. Reuses `runPhase2_5.mjs:56-66`. *Doc:* criteria 8/11 struck+corrected; CONTEXT "Spine contract
  version"; **ADR 0020**.

- **RD-Q6 — which `unconfirmed[]` satisfies the parity gate (criterion 9).** *A:* the existing
  `spine.unconfirmed` disposition array (a `SPINE_DISPOSITION_KEYS` member) — no new field; any non-empty array
  downgrades `SPINE_PARITY_EVIDENCE_MISSING` to a warning. Mechanical, no semantic linkage check. *Doc:*
  criterion 9.

- **RD-Q7 — does the orchestrator synthesize `covered` rows (criteria 2, 5).** *A:* NO. Completeness =
  mechanical coverage ∪ resolver-authored `not-applicable`/`deferred` rows; `covered` is validation-legal but
  never orchestrator-written. Keeps the coverage decision single-sourced (mechanical). *Doc:* criteria 2/5.

- **RD-Q8 — evidence-pointer path form (criteria 6, 7).** *Catch:* the resolved capability path and the runDir
  sibling path are ABSOLUTE and would leak the homedir into the committed per-run spine. *A:* repo-root-relative
  POSIX strings, relativized at the I/O edge. *Doc:* criterion 7.

- **RD-Q9 — `used`+`count:0` normalization (criterion 7).** *Observation:* mechanically unreachable in the live
  manifest (`used` ⇒ `count>=1`). *A:* keep the defensive `→ empty` guard; note it is currently vacuous. *Doc:*
  criterion 7 (no behaviour change).
