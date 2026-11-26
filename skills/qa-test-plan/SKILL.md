---
name: qa-test-plan
description: Draft or continue a feature QA plan through its human-approved skeleton and detailed stages.
version: 0.1.0
command: echo "doc-only skill — follow the planning instructions in SKILL.md"
disable-model-invocation: true
---

# QA test plan

Given a Jira feature key, create or continue `test-plan.md`, and always its companion `briefing.md` beside it, in the feature's canonical folder (below). Keep the plan readable and editable by its owner. Read the [plan template](templates/test-plan.md), [briefing template](templates/briefing.md), [coverage guide](references/coverage.md), [variants and oracles guide](references/variants-and-oracles.md), and [surfaces and objects guide](references/surfaces-and-objects.md) when their rules apply. For a stateful Library report feature, the [behavior model guide](references/behavior-model.md) adds an optional feature module on the report base model (Skeleton stage, step 6).

## Canonical folder

Every plan lives in exactly one place: `<main-root>/output/qa-test-plan/<KEY>/`, where `<main-root>` is the primary `qa-skills` checkout (`resolveMainRepoRoot`; `QA_SKILLS_MAIN_ROOT` overrides). A worktree or managed clone is never the home of a plan: its `output/` is gitignored and deleted with the clone. `<feature-dir>` below always means this folder.

1. At the start of each session, run `node skills/qa-test-plan/scripts/feature-dir.mjs <KEY>`. It creates the canonical folder and prints its absolute path. Use that path for the stamp, every file edit, and every script, and give the owner that path.
2. If your file tools cannot write there (for example, a worktree-isolated session refuses the primary checkout), work in the current clone's `output/qa-test-plan/<KEY>/`. When the canonical folder already holds a plan, first run `feature-dir.mjs <KEY> --seed-to <clone-folder>`. Before every stop for the owner, run `feature-dir.mjs <KEY> --sync-from <clone-folder>` and confirm it exits 0. The sync copies new and changed files, never replaces a different `draft.frozen.*`, and copies nothing on a conflict. Report the canonical path, never the clone path, as the plan's location.

Then run `node lib/run-receipt/stamp.mjs --skill qa-test-plan --run-dir <feature-dir> --phase start`. When you stop for the owner, run it again with `--phase end`. Stamps are best effort: ignore a failed stamp; it never blocks the plan.

**Stage trace:** when a step starts, run `node skills/qa-test-plan/scripts/stage.mjs --run-dir <feature-dir> --stage <name> --open`; when it ends, run it again with `--close` (or `--fail`, or `--skip` for a step you skip). The steps: `sources` (skeleton steps 1–4), `draft` (5), `model-author`, `model-run` and `coverage` (6; reopen them as often as you return), `pbt` (the agent's PBT work: driving Bombadil, triage, replay), `freeze` (7), `questions` (8), `briefing` (9), `owner-review` (open it at every stop for the owner, close it when the owner answers), and `detailed` (the detailed stage). At each stop, ask the owner how many minutes the review actually took; record the answer in Context and close the gate with `--close --minutes <n>`. Like stamps, a failed stage call never blocks the plan.

## Helper loading

Load helper instructions at the branch below; keep their findings in this plan. Resolve installed `mattpocock-skills:grilling`, `mattpocock-skills:research`, and `mattpocock-skills:domain-modeling` through the session skill catalog and read the returned `SKILL.md` paths. Repository helpers have the paths below. If a helper is unavailable, record the gap and continue only with supported facts. Reuse guidance without starting a helper's separate reproduction, publishing, or artifact workflow; honor its invocation restrictions.

- Before asking unresolved scope or expectation questions, load `mattpocock-skills:grilling`; apply its decision dependencies while asking **one question at a time**, as this plan requires.
- Before gathering source facts, load `mattpocock-skills:research`; follow claims to primary sources. Reuse `skills/jira-cli/SKILL.md` for Jira, `skills/confluence/SKILL.md` for Confluence, and `skills/github/SKILL.md` for linked implementation evidence as needed. Keep research notes in Context.
- When terms or object relationships are ambiguous, load `mattpocock-skills:domain-modeling`; check the glossary, clarify the term with a concrete example, and record the owner's resolution without inventing product behavior.
- When linked customer defects inform scope or regression, load `skills/customer-defect-analysis/SKILL.md` and its complaint-identity guidance to distinguish the original complaint, related observations, and unknowns. Planning consumes sourced findings; a new reproduction or RCA is separate work.
- Before selecting product checks for a surface or object, load `skills/strategy-test/SKILL.md`, then only its relevant Topic Map entries. Treat operational knowledge as hints subordinate to Jira/design evidence.
- When identifying reusable test objects, load `skills/strategy-object-inventory/SKILL.md`; query only when the environment and needed capability are known. If not known in the skeleton, keep them as questions; resolve the detailed object table in the detailed stage.

## Owner briefing

Always write `briefing.md` with the plan, even when the owner knows the feature well. It is the owner's first read: what the feature is in two minutes, the must-know facts, what to align with developers, the risks that can ship a defect unnoticed, and the objects the owner must provide. Plan and briefing share one source of truth. Each case the briefing names exists in the plan. Each `Qn` it names is a numbered open question or an answered `Qn` in Assumptions. Each risk bullet names its covering cases.

- Mark each must-know case title in the plan with ★. Mark each top risk with ⚠ in the plan's Risks table and repeat it under the briefing's risks.
- Turn every gap you find into an Align with developers row: a design TBD, a code-vs-design mismatch, an undecided default, or an unowned dependency. When the owner or a developer answers, mark the row **Decided:** and move the answer into Assumptions.
- When linked PRs are readable, add the optional Code findings section, labeled as current implementation, and turn each mismatch into an alignment row.
- Keep source statements apart from *Inference:*. Never copy credentials; name accounts by environment-variable name.

## Skeleton stage

1. Read the feature, comments, acceptance criteria, and linked issues in Jira. Record each source read under Context. Follow linked/child defects of the feature and relevant siblings back to their expected behavior; add regression cases or a one-line reason they do not apply. Skim `knowledge/domain/` and `knowledge/operational/` for hints subordinate to Jira/design. Keep source statements distinct from inference.
2. Once, ask the owner for the design document or an explicit “no design”, and for the Figma file or frames. If either is unavailable or unanswered, record it as an open question; do not infer design decisions.
3. Once, ask whether this feature ports a legacy surface. If yes or unresolved, inspect a relevant sourced capability matrix when one exists. Cover its dimensions and retain every `Unconfirmed` item as an open question. Do not treat WebStation as proof of native Workstation behavior.
4. Search `knowledge/cross_functional/` for relevant patterns. Check each candidate's `applies_when` against the feature and apply `skip_if` first; when it matches, write a case under its `target_category`. Keep no more than five scenarios per pattern.
5. Draft the short skeleton from the template. Use global `TC-01` IDs and one line per case. Include the Component header (source value or `Unknown`), fixed categories, free-form subcategories, editable team-standard defaults, a reason for every empty category, and coverage rows that point to cases that exist. **Variants:** Each case names one main path and optional variants. Pairwise or representative reduction is allowed only where the plan states why. Variants that were not run become a Gaps note on a passing case, never a block.
6. Optional, for a stateful Library report feature only (the guide says when to skip it): follow the [behavior model guide](references/behavior-model.md). Write the feature module in `<feature-dir>/model/`, run it, turn each result into an open question, alignment row, or case, and fill `model/coverage.md` until `node skills/qa-test-plan/scripts/check-model-coverage.mjs <feature-dir>` exits 0. Add the plan's one Coverage row that links `model/coverage.md`; `node skills/qa-test-plan/scripts/model-walks.mjs <feature-dir>` then writes `model/walks.md`, a few short test walks that take every case arrow. When you skip it for such a feature, give the one-line reason in Context.
7. Check the [coverage guide](references/coverage.md), [variants and oracles guide](references/variants-and-oracles.md), and [surfaces and objects guide](references/surfaces-and-objects.md) against the evidence. Add only applicable checks; preserve unknowns as questions instead of filling gaps with guesses. Then, before any owner question or edit, run `node skills/qa-test-plan/scripts/freeze-draft.mjs <feature-dir>` to freeze this raw AI draft beside the plan as `draft.frozen.md` (verbatim) and `draft.frozen.json` (sha256, revision, case IDs). When `model/` exists, the freeze also records the sha256 of its files and of the base model files it extends. The freeze is write-once: a re-run or later revision keeps the first freeze and only appends to `draft.frozen.notes.jsonl`.
8. Ask unresolved questions one at a time in chat, in priority order. Number open questions and keep each number when it moves. Keep every unanswered question in the file. When the owner answers, move it to Assumptions as `Qn` with the answer and who supplied it, and mark the matching briefing row **Decided:**. The owner may also edit the file directly. Never reuse or repurpose a TC id: an edited case keeps its id, a new or split case takes the next unused number, and a deleted id is retired for good. Questions only a developer can answer go to the briefing's alignment table, not to the owner.
9. Write `briefing.md` from the [briefing template](templates/briefing.md); its Objects to provide section may say "Pending environment". With a behavior model, its State combinations section embeds the `model/coverage.md` table unchanged; copy it again whenever that table changes. Present the skeleton and briefing, and check them against the self-review in the template. Keep the plan within 60 lines plus 1.5 lines per case. Set `Status: skeleton`, run the frozen Jira handoff (see Jira handoff), and stop for owner review.

The owner alone opens the detailed stage by changing the status to `skeleton-approved` or explicitly saying so in chat. A chat approval must be recorded in Context with who approved and when. If neither source proves approval, keep `Status: skeleton` and stop. Do not infer approval from silence, a request to finish, or the plan's content.

## Detailed stage

Continue the same plan only when its status is `skeleton-approved` or Context records the owner's explicit chat approval. Move each answered question to Assumptions with the answer and responder; leave unanswered questions visible and ask for missing decisions. Preserve the approved case IDs, intent, and scope. Ask the owner before changing scope.

**Run order (optional):** If the plan uses parallel execution and the case count is large enough to justify it (typically 20+), add a `Run order` section. Group case IDs into lanes (G1..Gn), each marked `sequential` or `parallel`. List dependencies with `after: Gx`. Note which fixtures are created once and stay read-only vs. which are copied per lane. `qa-test-run` consumes this to default 4 lanes (max 5, or 1 lane if the section is absent). Skip this section if cases must run in a strict single sequence or if parallelism would not improve throughput.

Load `strategy-object-inventory` and query it only after the environment and needed capability are known. Add only objects used by cases. Use one row per physical object; put aliases in that row. Record exactly one status: `existing`, `to-create`, `to-create (unverified)`, or `prerequisite`. For an inventory match, record its location and verified capabilities. A name-only match proves existence only; it does not prove the capability a case needs. Give each new object a concrete creation recipe. Mark a recipe `to-create (unverified)` when it or a required capability lacks evidence, and state what must be verified. Treat accounts, environment, build, browser, data, and manual tools as prerequisites. Refer to accounts by environment-variable name only; never copy credential values. Mirror every object the owner must create or supply into the briefing's Objects to provide table, with the cases that use it.

Add Environment and data with the environment URL/name, build, browsers, and required data. Expand every approved case-list ID into exactly one block with `Pre:`, numbered actions, and an indented `→` expected result for each observable action. Keep variations as ordinary numbered steps beginning `Repeat with ...`, with their expected outcomes. Include adjacent regression cases or suites and useful default exit criteria: all P0 pass with no open blocker or critical defect; every P1 has a result and any failure has a defect or recorded waiver; every to-create object is created, reopened, and recorded in the inventory.

**Expected results and oracles:** Each case's expected results are observable UI or data outcomes traced to an AC, the design, or a linked defect. Do not require byte-equal CSV, object-ID, or settings equality against independently authored controls unless the plan explicitly names why that equality is the requirement. If a plan says equivalent filter forms need not produce byte-identical SQL, trust that: the assertion is against user-visible behavior, not internal representation.

Keep case blocks in `test-plan.md` through 40 cases and about 600 lines. Above either limit, replace the affected category's blocks there with one relative link such as `[Functional cases](cases/functional.md)` and put those same blocks in `cases/functional.md`. Preserve the category tree and global IDs; each block lives in one place. Keep Context, Open questions, Assumptions, Scope, Risks, Coverage, Test objects, Environment and data, Regression, and Exit criteria in the main file. Set `Status: detailed` only after every listed case has a block, every object has a valid status and use, all environment and regression details are present, and the shared reader accepts the plan. Stop for the owner; only the owner opens final execution by setting `Status: approved`. When a session finds the plan at `Status: approved`, or the owner sets it in chat and you write it, run the approved Jira handoff once.

## Jira handoff

Two gates send the feature folder to the feature's Jira issue (the plan header's Jira key, else the folder's base key) as one zip, written to `<feature-dir>/jira/` (never inside the zip):

- **Frozen**, at the skeleton stop (step 9), after `check-briefing.mjs` passes: `node skills/qa-test-plan/scripts/jira-update.mjs <feature-dir> --event frozen`. It attaches the package and comments with the issue's QA Owner mentioned (`customfield_10520`; `JIRA_QA_OWNER_FIELD` overrides), asking for review.
- **Approved**, at `Status: approved`: `node skills/qa-test-plan/scripts/jira-update.mjs <feature-dir> --event approved`. It attaches the approved package and comments.

Run it against the canonical folder (sync a clone first). Each prints one JSON line; tell the owner the attached file name. The zip leaves out `jira/`, `receipts/`, `trace.jsonl`, dotfiles and `.env` files. `uploads.jsonl` beside the zips stops a second upload of unchanged content (so a re-run in a later session is safe), and a re-run after a failed comment retries only the comment. `--dry-run` shows the plan without any Jira call. Exit 2 means refused and nothing was sent: the gate is closed, the package is over 100 MB, or a file looks like it holds a secret (the result names the file; remove the secret, then re-run). Exit 1 is a Jira failure: report the reason and keep planning. A Jira failure never blocks the plan.

## Closing a plan

Set `Status: superseded` with a `Superseded by: <folder>` header line when the plan is split into platform folders or replaced by a new folder.
Set `Status: abandoned` when the owner stops the plan. Neither status opens execution. Never delete the plan folder.

## Completion

Optional: run `node skills/qa-test-plan/scripts/xmind.mjs <feature-dir> <output.xmind>` to export a one-way XMind copy; edits in XMind do not sync back.

Run `node skills/qa-test-plan/scripts/check-briefing.mjs <feature-dir>` after each plan or briefing edit; it exits 0 only when `briefing.md` exists, the plan links it, its required sections are present, its case, question, and risk references resolve, no id from `draft.frozen.md` now names a different case (the error gives the next free id), and, when `model/coverage.md` exists, the briefing's State combinations table matches it and the plan's Coverage links it.

A stage is never ready while its files exist only in a clone: the canonical folder must hold the current plan, briefing, and freeze (step 2 of Canonical folder). The skeleton is ready when the shared plan reader accepts it, the briefing check passes, all coverage references resolve, all empty categories explain why, any behavior model passes `check-model-coverage.mjs`, the skeleton line budget holds, and the owner can review its one-line approval gate. The detailed stage is ready when the same reader accepts all main-file or linked cases, the briefing check passes with Objects to provide filled, and the separate final `approved` gate remains closed.
