# BCIN-8194 dashboard eyeball — live findings ledger (part 1)

> **Multi-part ledger.** Part 0 —
> [`2026-07-31-bcin-8194-dashboard-eyeball-findings-0.md`](2026-07-31-bcin-8194-dashboard-eyeball-findings-0.md)
> — is the entry point and carries the run identities, preconditions, deviations, phases 0 → 4a,
> checks 3.7 and 3.9, and the plan-comparison methodology correction. **This part** covers phase
> 4c and retained phase-4a findings. **[Part 2](2026-07-31-bcin-8194-dashboard-eyeball-findings-2.md)**
> covers phases 4b–7 and carries the consolidated verdict, full finding inventory, and ordered fix
> list.

**Run identities (repeated so this part reads cold):**

| Arm | Mode | Run id |
|---|---|---|
| A | exhaustive, live evidence, `--as-of 2026-07-19`, `--dry-run` | `20260731T052706Z-a69402a8` |
| B | legacy, `--reuse-evidence-from <A>`, `--as-of 2026-07-19` | deferred until fixes + fresh Arm A |

Feature BCIN-8194. Dashboard:
`http://127.0.0.1:4320/#qa-plan-orchestrator/BCIN-8194/20260731T052706Z-a69402a8`
Worktree `.claude/worktrees/qa-orchestrator-wiki-phase7-e15f15` — **DO NOT DELETE.**

---

## FINDING 4c-a — phase 4c OVERWRITES phase 1's dispatch manifest. **Data loss. Highest severity in this run.**

**What happened.** Phase 4c wrote its fan-out manifest to
`<run-dir>/.orch-phase1-manifest.json` — byte-for-byte the same path phase 1's evidence-dispatch
manifest occupied. That file now contains **15 `qa-compress` requests**
(`compress_group_g0_r1.json` …), mtime `15:10:18`. Phase 1's manifest — the record of which four
evidence families were dispatched, to which agents, with which task text — is **gone, with no
backup**.

**Why it matters, precisely.** Stage 1 made a deliberate decision that a dispatching phase shows
**two input rows per subagent call**: the rendered prompt AND the dispatch manifest ("The dispatch
manifest gets its own input row rather than sharing the prompt's, so a phase-1 dispatch shows two
input files"). The dashboard still renders that row for all five phase-1 `llm` calls, and every one
of them now points at phase 4c's compress dispatches:

```
qa-evidence-jira  -> manifest_path: <run>/.orch-phase1-manifest.json   (now 15 qa-compress requests)
qa-evidence-figma -> manifest_path: <run>/.orch-phase1-manifest.json   (same file)
```

So the page makes a specific, checkable provenance claim — "this is the manifest that dispatched
the jira evidence agent" — and serves something else entirely. **This is precisely the class of
defect the eyeball exists to find**, and it is invisible unless you open the row and read it: the
row is present, the link resolves, the file parses, and the content is wrong.

**Root cause, confirmed in source** — `scripts/lib/spawnAgents.mjs`:

```js
// line 109 — the FAN-OUT path: the phase is hardcoded into the default name
const manifestPath = opts.manifestPath ?? (dirname(agents[0].outputFile) + '/.orch-phase1-manifest.json')

// line 145 — the SINGLE-AGENT path: correctly parameterized by phase
const manifestPath = dirname(outputFile) + `/.orch-${phasePrefix}${agentId}-manifest.json`
```

The fan-out default is literally named `phase1` no matter which phase is dispatching, and its
directory is taken from the first agent's output file. Consequences across this run:

| fan-out | agents | output dir | manifest written | outcome |
|---|---|---|---|---|
| phase 1 | 5 evidence agents | run root | `<run>/.orch-phase1-manifest.json` | correct, by luck |
| phase 4a | 6 shards | `drafts/` | `<run>/drafts/.orch-phase1-manifest.json` | **misnamed** (finding 4a-a), no collision only because the directory differs |
| phase 4c | 15 compress groups | run root | `<run>/.orch-phase1-manifest.json` | **COLLIDES — overwrites phase 1** |

Any two fan-outs whose agents write into the same directory collide. Phase 1 and phase 4c both
write to the run root, so on **every exhaustive run** phase 4c destroys phase 1's manifest. A
legacy run never reaches 4c, which is why no previous run exposed this — and why it took an
exhaustive run to find it.

**Blast radius is bounded, and worth stating exactly.** The per-agent **prompt sidecars**
(`phase1_jira_output.md.prompt.txt`, `…_figma_…`, `…_confluence_…`, `…_github_…`,
`…_supporting_T011413Z-6_…`) are separate files and are all intact, so the prompt half of Stage 1's
two-row decision survives and check 2 still passes. What is lost is the manifest half: the
structured agentName → output_file → task mapping for phase 1. For this run it is recoverable from
this ledger, which recorded it before the overwrite:

| agentName | output_file | task bytes |
|---|---|---|
| `qa-evidence-jira` | `phase1_jira_output.md` | 6607 |
| `qa-evidence-figma` | `phase1_figma_output.md` | 3201 |
| `qa-evidence-confluence` | `phase1_confluence_output.md` | 7444 |
| `qa-evidence-github` | `phase1_github_output.md` | 15339 |
| `qa-evidence-jira` (supporting) | `phase1_supporting_T011413Z-6_output.md` | 1118 |

**Fix.** Parameterize the fan-out default by phase exactly as line 145 does, or make every fan-out
call site pass `opts.manifestPath`. Owner: `scripts/lib/spawnAgents.mjs:109`.
Ratchet-worthy: a test that drives two fan-outs into one directory and asserts distinct manifest
paths would have caught this, and nothing today does.

---

## Finding 4a-h — the design-vocabulary lens is measuring code-fence tags and filenames

Phase 4a closed with `PHASE_4A_COMPLETE` but emitted this advisory:

```
phase4a internal state invariants advisory: Internal-state invariants missing from draft (87/178):
skills, confluence, markdown, confluence_raw_page_6479348189_BCIN, typescript, tsx, jsx, json,
bash, java, python, xml (+75 more). Each token is a design_contracts identifier the draft must
assert verbatim — see references/coverage-completeness-lenses.md INTERNAL_MODEL_PARITY.
```

**Not one of the twelve named tokens is a design-contract identifier.** They are:

- **code-fence language tags** — `typescript`, `tsx`, `jsx`, `json`, `bash`, `java`, `python`,
  `xml` — harvested out of the design page's fenced code blocks. (The phase-1 confluence agent
  independently checked this same page for `^(typescript|tsx|jsx?|json|bash|java|python|xml)wide\d+$`
  collapsed-code-block corruption, so the page is known to be full of such fences.)
- **an artifact filename** — `confluence_raw_page_6479348189_BCIN`, i.e. the evidence file's own name.
- **generic prose words** — `skills`, `confluence`, `markdown`.

The advisory demands the draft "assert verbatim" 178 such tokens and reports 87 missing. A drafter
that complied would be writing `typescript` and `json` into test scenarios. This is the same class
as finding 1-a — naive token mining over free text — and it means the `INTERNAL_MODEL_PARITY` lens
is scoring noise. It is non-blocking today (advisory only), which is the only reason it did not
derail the phase; if it were ever promoted to blocking it would be unsatisfiable.

Owner: the design-vocabulary extractor feeding `loadDesignVocabulary` /
`references/coverage-completeness-lenses.md`.

---

## Phase 4c — compress (exhaustive only). **All 15 groups: 13 `keep-separate`, 2 `merge`. 122 -> 119.**

Phase 4a produced **122 candidate scenarios** (assembled draft: 122 scen / 122 `Iterates:` /
122 `Applies to:`, 151,893 bytes, zero label violations). Phase 4c grouped them into **15**
same-behavior candidate groups at `COMPRESS_GROUP_THRESHOLD=0.8` and dispatched one `qa-compress`
agent per group.

**Final result: 2 merges out of 15 groups**, removing 3 candidates (122 -> 119). Each is cheap (~24–47s, ~43k tokens) and
each returned a specific, evidence-grounded refusal. The refusal reasons cluster into three kinds:

| kind | groups | example |
|---|---|---|
| **surface/subcategory boundary** | g1 | three `content-format-snapshot-scope` values whose steps ARE a pure textual substitution, but which sit on `Library-Dashboard/authoring`, `Library-Report/authoring` and `Library-Document/consumption` — "merging never spans a subcategory or surface" |
| **divergent expected result** | g0, g4, g6, g7 | g6's two wire-contract candidates assert *opposite* facts — one that `notSendEmail` is the only additive field, the other that it is absent entirely; merging would erase the exact P0 claim under test (CT39/CT40) |
| **different underlying mechanism** | g2, g3, g9 | g3/g9 are the File/FTP pair the operator ruled independent; g2 found Snapshot carries **no** `featureTagId` while Email does, cross-checked against the spine's own `unconfirmed[]` entry `feature-flag-none-named-for-snapshot-delivery-option` |

**Finding 4c-b — on this feature the compress inversion compresses nothing, and the surface rule
is the dominant reason (design, provisional pending 4 groups).** ADR 0021's premise is that
exhaustive drafting over-generates and 4c mechanically merges the duplicates back down. Here 4a
generated 122 and 4c has merged **zero** so far, at a cost of 15 dispatches (~640k tokens
projected). Two candidate explanations, and the evidence favours the second:

1. *The shards drafted well* — each per-value scenario genuinely differs, so there is nothing to
   merge. Partly true: the agents' refusals are substantive, not evasive, and several caught real
   distinctions (g2's missing feature tag, g6's presence-vs-absence assertion) that a merge would
   have destroyed.
2. *The merge licence is close to unsatisfiable in this pipeline's own output shape.* G2 requires
   steps **and** expected results identical modulo the iterated value, **and** the same surface and
   subcategory. But phase 4a shards **by ledger section**, and per-value scenarios routinely carry
   their own `Applies to:` surface coordinate — g1 is the clean demonstration: its three candidates
   were textually identical modulo substitution and were still refused purely on the surface rule.
   The two constraints interact so that the very candidates most likely to be duplicates are also
   the ones most likely to differ by surface.

If the remaining four groups also return `keep-separate`, the honest reading is that **4c is
currently a no-op cost centre on this feature** — it neither dropped nor merged anything, and its
audit sidecar will record 0 merged candidates. That is a defensible safety property ("nothing was
dropped" is trivially true) but it is not what the ADR predicts, and it should be measured on a
second feature before concluding the phase is redundant.

**Note for the A/B:** because 4c merged nothing, Arm A's scenario count going into 4b is the full
exhaustive 122. The exhaustive-vs-legacy delta will therefore be dominated by 4a's per-value
expansion, not by 4c's compression — the compression contributes nothing to the difference.

### 4c final tally — corrected

Two earlier provisional notes in this section ("0 merges" at 11 groups, "1 merge" at 14) are
**superseded** by this final tally over all 15 groups:

| disposition | count | groups |
|---|---|---|
| `keep-separate` | 13 | g0–g7, g9, g10, g12, g13, g14 |
| `merge` | **2** | g8 (2 -> 1), g11 (3 -> 1) |

**Both merges are good, and together they are the positive control.** g8 first: It folded the two
`email-notification-toggle-state` candidates — `disabled (notSendEmail=true)` and
`enabled (notSendEmail absent — default)` — into a single survivor carrying both values on its
`Iterates:` line. Its justification is exactly what the licence is for: identical three-step
sequence (toggle+save → reopen via `CS-su-p3-2` → read back via `CS-su-p3-3`), same fixtures, same
`Covers` set (S30/CT30), same surface pair, and every observable a clean substitution across one
boolean. It correctly judged "no warning" vs "no error" to be restatements rather than divergence.

So the compress step **does** fire when its preconditions are genuinely met — which materially
strengthens the reading of the other 13. Those are not a broken agent refusing everything; the same
agent merged when merging was right. The refusals are substantive:

- **g6** would have erased the P0 wire contract itself (one candidate asserts `notSendEmail` is the
  only additive field, the other asserts it is absent entirely — opposite facts, CT39/CT40).
- **g2** caught that Snapshot carries **no** `featureTagId` while Email does, cross-checked against
  the spine's own `unconfirmed[]` row `feature-flag-none-named-for-snapshot-delivery-option`.
- **g10** read the spine's dimension rationale and found Email/Snapshot are `class_id: filter-option`
  while the operator-accepted collapse covers only the distinct `unaffected-filter-sibling` class —
  i.e. it declined to over-apply the operator's own accepted collapse.
- **g3, g5, g9, g14** all independently honoured the File/FTP independence ruling, three of them
  citing the privilege flags / feature tags / message ids from the spine rather than the instruction.

**Revised finding 4c-b.** The compress ratio on this feature is **2 merges / 122 candidates**, net
122 -> 119 scenarios. The dominant blocker is not agent conservatism but the licence's structural
constraints meeting phase 4a's output shape: G2 demands identical steps AND identical expected
results AND the same surface and subcategory, while 4a shards by ledger section and per-value
scenarios routinely carry their own `Applies to:` coordinate. **g1 is the clean demonstration** —
three candidates that WERE a pure textual substitution, refused solely because they sat on
`Library-Dashboard/authoring`, `Library-Report/authoring` and `Library-Document/consumption`.

For the A/B this means the exhaustive-vs-legacy delta is produced almost entirely by 4a's per-value
expansion; 4c removes 3 of 122. The phase cost ~15 dispatches (~660k tokens) to remove three
scenarios. That is a real finding about ADR 0021's cost/benefit on this feature, and it
should be measured on a second feature before generalizing — a feature whose dimensions live on ONE
surface would let the licence fire far more often.

**The second merge, g11, is the more interesting one** — it is the operator-accepted collapse
being applied correctly and conservatively at the same time. It folded the three
`unaffected-filter-sibling` candidates (Alert, Mobile, FTP) into one survivor carrying
`Iterates: subscription-list-filter-options = Alert, Mobile, FTP`. Three things it got right:

1. It **overrode its own first-pass reading of the surface text** because
   `coverage_spine.json` tags all three `class_id: unaffected-filter-sibling`, `role: collapsed`,
   `collapsed_into: "File"` — i.e. it deferred to the structured spine field over its own prose
   impression, which is exactly the precedence the collapse machinery is built on.
2. It honoured the operator's *condition* as well as the decision: the full-array ORDER claim
   (SNAPSHOT immediately after EMAIL) was deliberately left out of the per-value merge and kept as
   its own scenario under `subscription-list-filter-array-order`, per the
   `filter-sibling-collapse-x-full-array-order` interaction the spine carries for that purpose.
3. It correctly scoped the File/FTP independence rule to the OTHER dimension
   (`subscription-delivery-type-selector-options`) and did not let it block a legitimate merge in
   `subscription-list-filter-options`.

So across 15 groups the agent applied the operator's accept, respected its attached condition,
refused to over-apply it (g10), and independently upheld the operator's reject four times
(g3, g5, g9, g14). **The collapse decisions made at phase 2.5 propagated correctly through
phase 4c in both directions.** That is a genuine end-to-end pass for the Stage 6 machinery.

### FINDING 4c-c — the audit sidecar is written but NOT attributed to phase 4c. The "nothing was dropped" claim is unverifiable from the phase card.

This is the exact question the brief poses for phase 4c, and the exact failure mode it names:
*"Is the audit sidecar on the page, and can a reader see WHICH candidates merged into which
survivor? That sidecar is the whole 'nothing was dropped' claim — if it is written but not
rendered, the claim is unverifiable from the dashboard."*

**The sidecar's CONTENT is excellent.** `context/coverage_preservation_audit_phase4c_r1.json`
(4933 B) carries `{ round: "phase4c", removed: [...] }` with exactly **3 rows for the 3 removed
candidates**, each naming `removed_title`, `disposition: "merged-into"`, `target_title` (the
survivor) and a substantial `reason`. A reader given this file can reconstruct every merge
completely. Both g11 rows even cite the operator's collapse-map decision and restate the condition
attached to it.

**But phase 4c does not declare it, and the phase card does not render it.**

| check | result |
|---|---|
| declared as a phase4c output in `trace.jsonl` | **NO** — phase4c declares 15 outputs, all `compress_group_g*_r1.json`; the sidecar is not among them |
| among phase4c's rendered artifacts on the page | **NO** — 18 artifacts render: the 15 group files plus `coverage_spine.json`, `run.json`, `task.json` |
| present in the global artifact ledger | yes, but with **`touched_by: []`** — no phase claims it |
| servable by `/api/artifact` | yes, HTTP 200 — *if you already know the path* |

So an operator on the phase-4c card sees fifteen per-group dispositions and **no audit at all**. The
one artifact that substantiates "nothing was dropped, only merged" is reachable only by knowing its
filename in advance. `touched_by: []` is the machine-readable statement of the same gap: the file
is in the run, and nothing in the run admits to having written it.

Fix: declare `context/coverage_preservation_audit_phase4c_r<round>.json` as a phase-4c output in
`scripts/lib/cli/phaseDeclaredIo.mjs` (owner: declaration). It is written unconditionally on the
exhaustive path, so unlike the per-family phase-1 case there is no Gotcha-16 risk in declaring it.

### FINDING 4c-d — `priority_budget_diagnostic` never reaches the page

The brief asks for this explicitly as an Arm-A measurement: *"`task.priority_budget_diagnostic`:
`{candidate_count, compressed_count, band, budget, formula}`. The pre- and post-compress counts say
how much 4c actually merged."* It is written correctly to `task.json`:

```json
{ "candidate_count": 122, "compressed_count": 119, "band": "pass",
  "budget": 147, "formula": "f = ledgerRows + spineDimensionValues (placeholder, §8.1)" }
```

and the string `priority_budget_diagnostic` **does not appear anywhere in the dashboard payload**.
The single number that says how much the compress phase actually did — 122 in, 119 out — is
invisible on the page that exists to report what the run did. Owner: `viewModel.mjs` (rendering).

*(Independently, this diagnostic corroborates the counts derived by hand in this ledger: 122
candidates, 119 after compression, matching the 3 audited removals exactly.)*

### 4c residual-duplicate signal

Phase 4c closed with:
`PHASE_4C_DUPLICATE_CANDIDATES: 17 pair(s) still above threshold 0.8 — reported (hints only)`

**17 pairs remain above the same similarity threshold that formed the groups**, after compression
ran. That is the quantitative form of finding 4c-b: the grouping metric keeps flagging pairs the
merge licence refuses, because the licence adds constraints (identical expected results, same
surface, same subcategory) that similarity scoring does not model. The signal is correctly emitted
as a non-blocking hint rather than a failure, which is the right call — but 17 unresolved hints
against 2 actual merges is the ratio worth carrying to the ADR 0021 review.

**Corroborating the fan-out root cause (finding 4c-a):** phase 4b, a SINGLE-agent dispatch, wrote
its manifest to `.orch-phase4b-phase4b-manifest.json` — correctly phase-named, via
`spawnAgents.mjs:145`. Only the fan-out path (line 109) hardcodes `phase1`. The two dispatch paths
behave differently in exactly the way the source predicted.
