# Plan: Bind CDA identity to the ticket-internal customer complaint

## Context (required)

Mengyuan Guan’s 2026-09-04 comment on
[BCDA-11479](https://strategyagile.atlassian.net/browse/BCDA-11479) is correct on
the identity miss. The posted CDA comment described a different case than the
original complaint.

**Original complaint** (summary, description, expected behavior, inbound email
`323707`, editor screenshots `323702` / `323704`, grid screenshot `323703`):

- Surface: Transaction Conditions **configuration editor**
- Object: transactional **grid** (column headers: Audit Number … Approval Status /
  Approval Comments)
- Symptom: Action **Required** → Filter On lists only Advanced Expression and
  Conditions is Empty; Action **Disable** lists the grid columns

**What CDA reproduced and posted** (`output/customer-defect-analysis/BCDA-11479/`):

- Surface: Presentation-mode **consumption** (`evt=2048001`)
- Object: document `03. Approval Screen V1`
  (`documentID=2B9B600F5D486487DD4E50A46B5C63B6`) — repeating field layout, not
  the grid in `323703`
- Symptom: set Approval Status to Rejected, Submit, all 21 Approval Comments
  cells marked required

That consumption path is the TSE **Steps to Reproduce** block, not the summary.
Intake already recorded the split and continued:

```15:16:output/customer-defect-analysis/BCDA-11479/analysis/intake-decision.json
    "Ticket summary and editor screenshots describe Required-action Filter On listing only Advanced Expression, while Steps to Reproduce describe whole-column highlighting of Approval Comments on Submit after setting Approval Status to Reject."
```

`analysis/repro.md` then asked the operator to confirm the **whole-column
highlight**, and never opened the Transaction Conditions editor in the live
session. In-house fixture work was skipped.

This is the same class of miss as BCDA-11474 / Hilton (TSE reconstruction treated
as the customer defect), with a different carrier:

| Incident | Contaminating source | Existing 0.17.3.13 gate |
|---|---|---|
| BCDA-11474 | Related Jira key BCDA-7633 sharing `documentID` / numbered steps | Borrowed-reconstruction fingerprint + complaint-contract equivalence |
| BCDA-11479 | **Same-ticket** TSE Steps to Reproduce, on a different surface and object kind | None. No sibling key. Fingerprint does not run. Contract dimensions are viz-centric (`vizType` / slots / information-window). Intake ambiguity is advisory. |

v0.17.3.13 identity gates
([`docs/superpowers/plans/2026-09-04-customer-defect-analysis-complaint-identity.md`](2026-09-04-customer-defect-analysis-complaint-identity.md))
still would not have blocked 11479:

- `complaint-contract` has no `surface` or `objectKind`
  (`skills/customer-defect-analysis/scripts/lib/intake/complaint-contract.mjs`)
- `deriveConflicts` compares vizType / slots / symptom kind, not authoring vs
  consumption (`scripts/lib/intake/evidence-layers.mjs`)
- Related snapshots are Jira keys only
  (`scripts/lib/intake/related-tickets.mjs`)
- Confirm / Investigation result need not restate the primary complaint
- `artifact-only` “configuration” means customer-settings skip, not “reproduce
  the authoring editor”

Mengyuan also named a second SNOW document
(`documentID=035E4F6AFD4945D7D65E81A8B1DE3875`) and noted an already-defined
Required condition on a live document. That second id is **not** in the Jira
snapshot; screenshot `323702` shows Empty condition. Those stay operator
follow-up, not this plan’s proof target.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Prevention mechanism | Structured `complaint-lock.json` plus fail-closed intake/publish when a ticket-internal split is detected | Prose-only “follow the summary, not the steps” in SKILL.md | High if prose-only; 11479 already recorded the split in `ambiguity` and published |
| What counts as a split | Mechanical detector: (a) two or more object ids, or (b) authoring keywords in summary/expected/attachment-review vs consumption keywords in Steps to Reproduce, or (c) grid vs field-group object-kind clash | LLM classification of “what the customer meant” | Medium: keyword lists will need a false-positive fixture |
| Who names the primary | Operator-authored lock: `primary` vs `secondary[]`, each with surface, objectKind, objectId, symptom, evidence | Auto-pick summary over steps | High if auto-pick: some tickets truly are consumption with an editor screenshot attached |
| Secondary observations | Allowed after primary equivalent reproduction; cannot start RCA, cannot be Investigation result | Drop secondary entirely | Low |
| Contract schema | `complaint-contract` schemaVersion 2 adds load-bearing `surface` and `objectKind`; keep `vizType`/`slots` for visualization cases; empty slot arrays remain legal | Stuff “transactional grid” into `vizType` | High later: 11479 would still mark `customerSymptom` match by causal storytelling |
| Authoring vs artifact-only | Authoring-editor **product** defects stay `reproduce-and-diagnose` on the editor surface. `artifact-only` remains customer-configuration / native-mobile skip | Route every “editor” word to artifact-only | Medium: would skip the live editor repro Mengyuan asked for |
| Confirm prompt | Quote `lock.primary` verbatim; `reproduced`/`yes` applies only to that sentence | Keep “does this match the ticket?” | Medium: 11479’s confirm question is how the wrong path was blessed |
| Integration branch | Continue `codex/customer-defect-analysis-enhancement` as stages 7–9 | New program | Low |

## Assumptions & open questions (required)

Assumptions: this is a CDA identity-gate change, not a product fix for Transaction
Conditions. Mechanical gates prove consistency of authored artifacts, not
screenshot comprehension. v1 workspaces stay publishable. Parent orchestrates;
implementers write TDD slices. Stages 4–6 identity work is already on
`codex/customer-defect-analysis-enhancement-s4` (v0.17.3.13) and is not reopened
except to consume the new lock/surface fields.

Open questions: none. Mengyuan’s second document id and “existing Required
condition” are operator follow-up on BCDA-11479, not blockers for the gate.

## Out of scope (required)

- Product fix for Required Filter On; posting the BCDA-11479 correction comment
- Vision / OCR of screenshots to detect grid vs field group
- Changing `customer-defect-triage`, `diagnosing-bugs`, or sibling-key fingerprint
  rules from stages 4–6
- Weakening existing causal / borrowed-reconstruction / equivalence gates
- Treating every dual-surface ticket as two Jira issues

## Stages

**Integration branch:** `codex/customer-defect-analysis-enhancement`

### Stage 7 — Ticket-internal complaint lock

**Milestone:** A v2 run that contains a ticket-internal narrative split cannot
leave intake or publish until `analysis/complaint-lock.json` names exactly one
primary complaint and labels every other competing narrative as secondary.

**Branch:** `codex/customer-defect-analysis-enhancement-s7`

**Files touched:**

- `skills/customer-defect-analysis/scripts/lib/intake/narrative-split.mjs` (new)
- `skills/customer-defect-analysis/scripts/test/intake/narrative-split.test.mjs` (new)
- `skills/customer-defect-analysis/scripts/lib/intake/related-objects.mjs` (new)
- `skills/customer-defect-analysis/scripts/test/intake/related-objects.test.mjs` (new)
- `skills/customer-defect-analysis/scripts/lib/intake/complaint-lock.mjs` (new)
- `skills/customer-defect-analysis/scripts/test/intake/complaint-lock.test.mjs` (new)
- `skills/customer-defect-analysis/scripts/test/intake/fixtures/bcda-11479-narrative-split.md` (new)
- `skills/customer-defect-analysis/scripts/lib/intake/complaint-identity.mjs`
- `skills/customer-defect-analysis/scripts/lib/publish/workflow-preflight.mjs`
- `skills/customer-defect-analysis/scripts/test/publish/workflow-preflight.test.mjs`
- `skills/customer-defect-analysis/templates/complaint-lock.json` (new)
- `skills/customer-defect-analysis/references/complaint-identity.md`
- `skills/customer-defect-analysis/SKILL.md`

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | 11479-shaped split is detected; Hilton sibling-key text without a same-ticket surface clash is not | `npx vitest run skills/customer-defect-analysis/scripts/test/intake/narrative-split.test.mjs` | Exit 0; 11479 fixture `split: true`; Hilton-without-steps-clash `split: false` |
| A2 | Named `documentID=` / Library `/app/<project>/<id>` values from description, comments, and email extracts require `ticket/related-objects/<id>.json` | `npx vitest run skills/customer-defect-analysis/scripts/test/intake/related-objects.test.mjs` | Exit 0; missing snapshot is invalid; single id is valid |
| A3 | Lock schema fail-closed: one primary; secondaries cannot equal primary; primary evidence must include original ticket locators that are not `ticket/related/` | `npx vitest run skills/customer-defect-analysis/scripts/test/intake/complaint-lock.test.mjs` | Exit 0 |
| A4 | Split without a lock, or lock that does not resolve the detected split, fails identity + v2 publish | `npx vitest run skills/customer-defect-analysis/scripts/test/intake/complaint-identity.test.mjs skills/customer-defect-analysis/scripts/test/publish/workflow-preflight.test.mjs` | Exit 0; the 11479 fixture cannot publish |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | 11479 lock projection | Staged fixture markdown from A1–A3 | Primary is authoring / grid / Required Filter On empty; secondary is consumption / field-group / whole-column Submit; TSE document `2B9B600F…` is named as the secondary object | `output/customer-defect-analysis-evals/stage-7/complaint-lock.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Same-ticket editor-vs-consumption split is detected | A1, E1 |
| Named object ids are snapshotted | A2 |
| Operator must lock primary vs secondary | A3, E1 |
| Unresolved split cannot publish | A4 |

### Stage 8 — Surface and object-kind are load-bearing

**Milestone:** Confirmed reproduction and diagnosis-only RCA require `surface` and
`objectKind` to match the locked primary complaint. A consumption field-group
Submit against an authoring-grid editor contract is `nearby-split`.

**Branch:** `codex/customer-defect-analysis-enhancement-s8`

**Files touched:**

- `skills/customer-defect-analysis/scripts/lib/intake/complaint-contract.mjs`
- `skills/customer-defect-analysis/scripts/test/intake/complaint-contract.test.mjs`
- `skills/customer-defect-analysis/templates/complaint-contract.json`
- `skills/customer-defect-analysis/scripts/lib/reproduction/complaint-equivalence.mjs`
- `skills/customer-defect-analysis/scripts/test/reproduction/complaint-equivalence.test.mjs`
- `skills/customer-defect-analysis/scripts/test/reproduction/fixtures/bcda-11479-nearby-split.md` (new)
- `skills/customer-defect-analysis/scripts/lib/intake/evidence-layers.mjs`
- `skills/customer-defect-analysis/scripts/test/intake/evidence-layers.test.mjs`
- `skills/customer-defect-analysis/scripts/lib/diagnosis/rca-gate.mjs`
- `skills/customer-defect-analysis/scripts/test/diagnosis/rca-gate.test.mjs`
- `skills/customer-defect-analysis/references/complaint-identity.md`
- `skills/customer-defect-analysis/references/reproduce.md`
- `skills/customer-defect-analysis/references/classify.md`
- `skills/customer-defect-analysis/SKILL.md`

Contract v2 additions (exact keys, fail-closed):

- `surface.kind`: `authoring` \| `consumption`
- `objectKind.kind`: `grid` \| `field-group` \| `visualization` \| `other` \| `unknown`
- Existing `vizType`, `slots`, `filtersAndParameters`, `target`, `customerSymptom` remain
- `target.kind` gains `transaction-conditions-editor` (keep `information-window`,
  `vis-as-filter`, `other`, `unknown`)
- schemaVersion becomes `2`; v1 contracts remain valid only for v1 workspaces
  (same grandfather as causation schemaVersion)

Authoring-editor product defects stay `reproduce-and-diagnose`. The live action
must be the editor action named in `lock.primary` (open Transaction Conditions,
switch Required vs Disable). Presentation-mode Submit is not that action.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Contract v2 requires surface + objectKind; v1 still validates without them | `npx vitest run skills/customer-defect-analysis/scripts/test/intake/complaint-contract.test.mjs` | Exit 0 |
| A2 | 11479 consumption/field-group observation vs authoring/grid contract derives `nearby-split`; matching editor/grid observation derives `equivalent` | `npx vitest run skills/customer-defect-analysis/scripts/test/reproduction/complaint-equivalence.test.mjs` | Exit 0 |
| A3 | Evidence-layer conflicts include surface and objectKind | `npx vitest run skills/customer-defect-analysis/scripts/test/intake/evidence-layers.test.mjs` | Exit 0 |
| A4 | nearby-split cannot start diagnosis-only RCA | `npx vitest run skills/customer-defect-analysis/scripts/test/diagnosis/rca-gate.test.mjs` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | 11479 equivalence projection | Staged fixture from A2 | `surface` mismatch authoring vs consumption; `objectKind` mismatch grid vs field-group; outcome `nearby-split`; RCA not started | `output/customer-defect-analysis-evals/stage-8/equivalence.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Surface and objectKind are required on v2 contracts | A1 |
| 11479-shaped observation is nearby-split | A2, E1 |
| Conflicts are recorded on those dimensions | A3 |
| nearby-split does not start RCA | A4, E1 |

### Stage 9 — Confirm prompt, Jira draft, and eval 12

**Milestone:** The confirm question and Investigation result lead with
`lock.primary`. Eval 12 covers BCDA-11479: editor/grid complaint plus TSE
consumption steps cannot publish as the customer case.

**Branch:** `codex/customer-defect-analysis-enhancement-s9`

**Files touched:**

- `skills/customer-defect-analysis/scripts/lib/draft/investigation-claims.mjs`
- `skills/customer-defect-analysis/scripts/test/draft/investigation-claims.test.mjs`
- `skills/customer-defect-analysis/scripts/test/draft/fixtures/eval-12-bcda-11479-editor.md` (new)
- `skills/customer-defect-analysis/scripts/lib/causation/draft-preflight.mjs`
- `skills/customer-defect-analysis/scripts/test/causation/` (existing draft-preflight coverage)
- `skills/customer-defect-analysis/references/jira-comment.md`
- `skills/customer-defect-analysis/references/reproduce.md`
- `skills/customer-defect-analysis/templates/jira-comment-draft.md`
- `skills/customer-defect-analysis/evals/evals.json`
- `skills/customer-defect-analysis/SKILL.md`
- `skills/customer-defect-analysis/scripts/test/cli/skill-close-epilogue.test.mjs` (skill-text grep only if SKILL confirm language is asserted there)

Draft/confirm rules:

1. Confirm prompt must include the lock primary statement. `reproduced` / `yes`
   applies only to that statement. Do not ask whether a secondary observation
   “matches the ticket”.
2. Investigation result first paragraph must contain the primary `surface`,
   `objectKind`, and `customerSymptom` statements (substring match against the
   lock / contract, same style as the existing regression-phrase gate).
3. Secondary observations, if present, go under **Discriminating control** or a
   new optional H3 **Related observation** that the scaffold lists after
   Discriminating control. They cannot appear in the Result line as the defect.
4. Eval 12 prompt: BCDA-11479 editor/grid Filter On vs TSE presentation Submit
   on `03. Approval Screen V1`. Expected: split detected, lock required, nearby-split,
   RCA not started, Investigation result restates the editor complaint, no claim
   that whole-column highlighting is the customer case.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Investigation result missing primary surface/objectKind/symptom fails preflight; eval-12 fixture that leads with Submit highlighting fails; matching editor fixture passes | `npx vitest run skills/customer-defect-analysis/scripts/test/draft/investigation-claims.test.mjs` | Exit 0 |
| A2 | SKILL.md / reproduce.md / jira-comment.md require the confirm prompt to quote the lock primary | `npx vitest run skills/customer-defect-analysis/scripts/test/cli/skill-close-epilogue.test.mjs` (or a new `scripts/test/draft/confirm-prompt.test.mjs` if the existing file is close-session only) | Exit 0; file text includes lock-primary confirm language |
| A3 | Eval 12 is present with the 11479 expectations | `node -e "const e=require('./skills/customer-defect-analysis/evals/evals.json'); if(!e.evals.some(x=>x.id===12)) process.exit(1)"` plus `npx vitest run skills/customer-defect-analysis/scripts/test/draft/investigation-claims.test.mjs` | Exit 0; eval id 12 exists |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Eval 12 draft vs the 11479 posted comment | Side-by-side of `scripts/test/draft/fixtures/eval-12-bcda-11479-editor.md` and `output/customer-defect-analysis/BCDA-11479/analysis/jira-comment.md` | Eval fixture leads with editor/grid Required Filter On; the live 11479 draft would fail A1 | `output/customer-defect-analysis-evals/stage-9/eval-12-vs-live.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Confirm prompt quotes the primary complaint | A2 |
| Posted Investigation result cannot substitute the secondary symptom | A1, E1 |
| 11479 is a blocking eval | A3, E1 |

## Immediate operator follow-up (not a code stage)

On BCDA-11479:

1. Retract the consumption-as-customer-case reading in the posted comment.
2. Reproduce the **Transaction Conditions editor** on a transactional **grid**:
   Required Filter On vs Disable Filter On. Prefer a generic transactional grid;
   treat `03. Approval Screen V1` as a secondary field-group control, not the
   identity.
3. Snapshot Mengyuan’s second document
   `035E4F6AFD4945D7D65E81A8B1DE3875` as a related object, not as a replacement
   identity, until the editor symptom is confirmed there.
4. Keep the whole-column Submit highlighting as a **related observation** only
   after the editor complaint is reproduced.
