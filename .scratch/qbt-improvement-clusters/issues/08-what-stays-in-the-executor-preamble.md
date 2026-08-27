# What stays in the executor preamble vs the per-unit stub?

Type: grilling
Status: resolved
Blocked by:

## Question

`buildScenarioPrompt` still concatenates `renderKnownGapsBlock()` with all three GAP-2607 dossiers on every unit, plus C3 recipe, finding schema, JSON contract, and screenshot-sandbox prose. Harvest units sat on a ~6.8–7.3k input-token floor. This map trims; it does not require Grok `cache_read`.

What is run-invariant preamble versus per-unit stub (steps, oid, lane session, known leftovers)? When is GAP-2607 included (selector widget named in the unit vs never on Library Home description / SQL-view Save As / Export Options)? What screenshot-root prose can die once the hop is orchestrator glue rather than a child recipe (screenshot run-dir as an allowed root stays fog)?

## Answer

One concatenated `task`. Trim and gate. No `cache_read`, no system prefix, no skill-file pointer. [[Executor preamble]] vs [[Per-unit stub]] is a composition rule, not two files. GAP-2607 is token-gated as a whole block. Screenshot hop is orchestrator glue. Output contract is a skeleton. Leftovers are not a stub field. Run-dir as an allowed root stays fog.

**Delivery.** `buildScenarioPrompt` still emits one `task` string per unit. Drop unused blocks and shrink the rest. Do not add a cached prefix, a second system message, or a path citation this map cannot prove is cheaper under [[Grok inherit]].

**Executor preamble** (run-invariant; interpolations allowed). Role, Preflight, Environment Pool, browser environment + credentials, session-bootstrap *recipe*, transient-errors, execution instructions, C3 recipe when `c3Enabled`, compact findings recipe, compact output contract. Name is [[Executor preamble]] — not a bare “preamble” ([[Common Setup block]] already `_Avoid_`s that).

**Per-unit stub.** Scenario id/title/steps/checks (oid only if already in the step text), interpolated lane session name, scratch dir, screenshot write path + cite prefix, `finding_id` generation, v2 mark-check line, `scenario_id`. **Gated onto the stub:** GAP-2607, C2, C1, subscription nav.

**Not a stub field.** Leftovers / lessons. Production `lessonsText` stays unused. leftover-`ab` recovery stays fog. Pause-absent inject is [What is the run-scoped skip stamp, and what makes knowledge_save a real stage?](09-what-is-the-run-scoped-skip-and-knowledge-save-contract.md).

**GAP-2607.** Omit unless title / `operation` / steps / setup_steps / checks (action, expected, selector_hint, notes) match `\bselectors?\b`, `filterbox` / `filter box`, `panel selector`, `am selector`, or `parameter selector`. Hit → all three dossiers. Miss → omit (fail toward trim). Library Home description, SQL-view Save As, and Export Options are examples of no-match, not a campaign denylist. Per-dossier matching stays later. Do not reuse C2’s `OBJECT_NOUN` (`grid|report|dashboard` false-hits SQL-view).

**Screenshot hop.** Child writes `--filename="<sessionOwner>/.playwright-cli/<unitId>/NNN-slug.png"` and cites `scenarios/<id>/screenshots/NNN-slug.png`. Does not try the run-dir, `test -f` the canonical path, or `mv`. Orchestrator copies preserving basenames (Stage 5 prompts that emit `screenshotBlock` too). Audit-sweep renumber does not run on that copy. Dies: refusal/exit-0 novel, canonical `test -f`, `mv` recipe, “do not leave for the audit sweep.” Stays: 3-digit kebab slug, `--filename` not positional. Same trim in `skills/strategy-test/interaction-skills/screenshots.md`. Run-dir as an allowed playwright-cli root stays fog.

**JSON.** Keep status vocab, `failure_kind`, `errors[].code` enum, verification method names, one-sentence cite-prefix rule, and `defect_candidates[]` field name when C3. Replace the long fenced `result.json` example with an 8–12 line skeleton that interpolates `scenario_id` and one cited screenshot. Keep one findings-capture heredoc. Drop the duplicate required-key list from Preflight (capture command + `FINDING NOT STORED` contract stay). Stale-correction keeps the `supersedes_finding_id` rule plus a stub id.

**Consequence.** SQL-view / Home / Export units still receive transient-errors and C3 (when enabled). Only GAP-2607 and the screenshot novel come off those units.

This ticket does not implement the contract.

## Comments

- 2026-08-24: claimed in worktree `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-08-24-improvement-harvest-clusters` on `wayfinder/improvement-harvest-clusters`. Grilling opened on executor preamble vs per-unit stub. Facts already locked from destination: this map trims; it does not require Grok `cache_read`; screenshot run-dir as an allowed root stays fog. Code today: `buildScenarioPrompt` concatenates `buildPreamble` + env/session + scenario body + `renderKnownGapsBlock()` (all three GAP-2607 dossiers, no gate) + C3 (when `c3Enabled`) + always-on transient/instructions/findings/stale + `outputAndScreenshotBlocks`. Screenshot hop is still a child recipe (`test -f` + `mv`); the auditor does not collect `.playwright-cli`. Harvest floors: BCED-5250 7,213–7,517; BCVE-8232 6,810–7,317; BCIN-9122 6,780–6,934. BCIN-9016 did not file this cluster.
- 2026-08-24: Round 1 agreed. Delivery is one concatenated `task` (trim and gate; no cache_read; no file-pointer layer). GAP-2607 is gated as a whole block: selector-widget units get all three dossiers; Library Home description / SQL-view Save As / Export Options do not. Screenshot hop is orchestrator glue (child writes to allowed root; orchestrator copies to canonical without citation-breaking renumber). Run-dir as an allowed root stays fog. Matching rule, preamble/stub inventory, and remaining screenshot/JSON prose are round 2.
- 2026-08-24: Round 2 agreed. **Executor preamble** (not a bare “preamble”) vs stub as Q4 A — leftovers are not a new field here. GAP-2607 matches widget tokens on title/`operation`/steps/checks; the three harvest campaigns are no-match examples, not a denylist; miss → omit. Screenshot: literal `<sessionOwner>/.playwright-cli/<unitId>/NNN-slug.png` write path, cite canonical run-relative path, orchestrator copy preserves basenames (Stage 5 `screenshotBlock` too); refusal/`test -f`/`mv`/audit-sweep novel dies; same trim in `screenshots.md`. Output contract becomes a skeleton; one findings heredoc stays; Preflight duplicate key list drops. Confirm the lock.
- 2026-08-24: Operator confirmed the lock. Glossary headwords are [[Executor preamble]] and [[Per-unit stub]]. Resolved.
