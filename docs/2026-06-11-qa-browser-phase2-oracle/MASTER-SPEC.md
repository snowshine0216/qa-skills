# MASTER-SPEC — qa-browser-test Phase 2 (oracle + persistence + issue-filing)

**Mode:** backlog (3 IN items)
**Source design:** `docs/superpowers/specs/2026-06-10-qa-browser-test-parallel-exploratory-design.md` (Revision 4, reviewed; Phase 1 validated)
**Phase 1 validation:** `output/qa-browser-test/BCED-4819-defect-driven/VERDICT.md` (2/5 reachable High caught vs 0/6 baseline; C3 pipeline correct; GO for Phase 2)
**Driver:** BCED-4819 — Phase-2 adds the harder, code-coupled C1 oracle + in-place persistence + report-only defect filing to reach the Phase-2 recall bar (≥5/6 High, 0 false on controls).

---

## Spec-step → autodev-ordinal mapping

The design's build sequence numbers Phase-2 work as steps 5/6/7. autodev re-orders by dependency
(smallest/independent first to validate the loop; schema producers before consumers):

| autodev id | Design build-step | Component | §ref | Why this order |
|---|---|---|---|---|
| **001** | step 6 | In-place persistence probe (scratch Save-As → direct-Save → reload) | §6.8 | Smallest, fully self-contained in qa-browser-test, no schema deps → validates the loop |
| **002** | step 5 | C1 invariant oracle (operation_class + invariants.json + minted inv_id + two-stage binding) | §6.7 | Largest; settles the `product_defect` schema (inv_id, lane, generation, …) that 003 files |
| **003** | step 7 | Feedback + issue filing (`--file-defects` + severity gate + report-only Stage 8) | §6.6 / §6.9 | Consumes the settled defect schema; precision-machinery built, auto-file guarded off |

---

## IN-scope (3 items)

### 001 — In-place persistence probe  [design §6.8]
Add a C2-class persistence probe that creates an isolated scratch via Save-As, **direct-Saves the
scratch** (to exercise the dirty-flag path on an isolated object), asserts persistence on reopen,
then deletes the scratch and reloads the canonical `/edit`. Gated on the Phase-1 preflight's
`persistenceProbeEnabled` signal (already produced by `lanePreflight.decidePreflightOutcome`) AND a
per-scenario `persists` flag derived from the scenario's Save step. Scratch objects are named
`qa-<run>-scratch-<sid>-<gen>-<rand>` and GC'd by prefix at end-of-run. Targets the dirty-flag class
(`xf_post_save_dirty_flag_clearing_atomic_with_persistence`).

### 002 — C1 invariant oracle (two-stage content-key)  [design §6.7]
QPO emits `invariants.json` (post-Phase-5b, APPLIED-only). Add `operation_class` to the XF article
frontmatter + `xfReservoirProjection` + auditor prompt/output, derived on the qa-browser-test side
from the matrix `operation`. Two-stage binding: (1) bind invariants to scenarios by `operation_class`;
(2) gate each assertion on a runtime-observed predicate the executor computes (e.g. `co_copied`,
`group_vs_lone`). `inv_id = hash(pattern_id + invariant_index)` over the **article** frontmatter
(stable). A violated invariant forces FAIL + a product-defect candidate. Extend the `product_defect`
schema with `inv_id?`, `lane?`, `generation?`, `confidence?`, `intermittent?`, `redaction_applied?`.
Reframe `relocation.md` so the lone-selector "born un-targeted" case is the documented exception that
the runtime gate must NOT false-fire on. Targets 5982-push, 5983 (+ Low C1 defects).

### 003 — Feedback + issue filing (report-only default, flag-gated filing)  [design §6.6/§6.9]
Stage 8 reports product defects (report-only; defect-report dedup runs ONLY here at triage). Stage 9
files GitHub issues ONLY behind `--file-defects` + a severity gate, **precision-gated**. Build the
machinery — `--file-defects` flag, severity gate, `product_defect → issue` adapter, fingerprint dedup
at triage, and wire the already-resolved redaction (`redactEvidenceObject`) + channels-serialization
(`serializeDedupedSignal`) helpers into the persistence path. The **precision gate defaults to
"not measured → refuse to auto-file"** (per spec non-goal "no auto-filing until precision is
measured"); enabling real auto-file requires Plan D's holdout measurement + a live env (out of this
environment's reach — see SKIPPED.md).

---

## OUT-scope

See `SKIPPED.md`. Summary: the **§6.9 execution→reservoir auto-ingestion** feedback loop is a spec
non-goal (deferred). The **actual holdout precision measurement** (T1 eval-harness green + T3 holdout
recall) is blocked on Plan D (eval harness, still stubbed) + a pinned live defective build — out of
this environment. Item 003 builds the *machinery* and the *default-off guard*; it does not *measure*
precision.

## Note on the issue-report instruction
Per the user's instruction this turn: any product/spec issue discovered during Phase-2 implementation
is **reported in a written issue report**, not filed as a Jira/GitHub ticket. The final close-out
collects these into `ISSUE-REPORT.md` under the run dir.
