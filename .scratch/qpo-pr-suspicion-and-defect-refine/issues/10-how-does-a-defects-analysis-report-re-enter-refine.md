# How does a defects-analysis report re-enter Refine?

Type: grilling
Status: resolved
Blocked by: 02, 05

## Question

[What structured fields does a defects-analysis report carry that Refine could consume?](02-what-defects-analysis-report-fields-refine-could-consume.md) is the fact base. QPO does not read `output/defects-analysis/` today. Gap-miner will not rewrite this feature's plan.

What is the ingest contract so a later `defects-analysis` report adjusts **this** feature's `qa_plan_final.md` through [[Refine]]?

Resolve: operator-supplied path vs auto-discover by feature key vs copy into QPO `context/`; which files become evidence (final report only vs whole run); same-key vs defect-key reports; idempotence with the Refine evidence hash; dispositions (`add | merge-into | supersede | no-change`) vs a new verb. Do not invent a second finalize path. Do not silently rewrite the plan from gap-miner XF drafts.

## Answer

**No ingest.** A later `defects-analysis` report does **not** re-enter QPO and does **not** adjust this feature’s `qa_plan_final.md`. There is no path, copy into `context/`, evidence-hash family, or Refine disposition for it. Do not invent a second finalize path. Do not rewrite the plan from gap-miner XF drafts.

**Independence.** `defects-analysis` only analyzes defects. It does not start, redirect, or mint a QPO run. QPO does not invoke `defects-analysis` and does not read `output/defects-analysis/`. `--refine` stays [[Refine]] (Jira, GitHub, Figma, hand-edits). `run.sh <KEY>` stays a new QPO run.

**Why.** In-tree defect PRs are already [[Generator-visible]] [[GitHub change impact]] ([Which defect-linked PRs become generator-visible evidence?](06-which-defect-linked-prs-become-generator-visible.md), [Must Refine re-search GitHub after a successful plan?](07-must-refine-research-github-after-a-successful-plan.md)). DA `pr_links` / section 6 are the same identities — duplicate. Residual-risk / P0 prose stays with [[Gap-miner]] and humans, not this plan. Report PRs still must not expand GitHub keys (no second hop).

**Not this map.** Timestamped `defects-analysis` run ids (always mint a new DA run, stop `FINAL_EXISTS` → `use_existing`) are a later DA effort. Unlinked escapes (empty Jira tree membership) stay [How does an unlinked escaped defect become Refine input?](11-how-does-an-unlinked-escaped-defect-become-refine-input.md), **without** a DA report path.

## Comments

- 2026-08-28: claimed for frontier grilling (wayfinder session continuing `docs/handoffs/2026-08-28-qpo-pr-suspicion-and-defect-refine.md`). Round 1 in progress. Unlinked discovery stays [How does an unlinked escaped defect become Refine input?](11-how-does-an-unlinked-escaped-defect-become-refine-input.md). Automation section stays [How is the Automation section distinct from EndToEnd?](13-how-is-the-automation-section-distinct-from-endtoend.md). Change-impact findings stay GitHub-minted ([What counts as a suspicion the planner must surface?](08-what-counts-as-a-suspicion-the-planner-must-surface.md) / [How does suspicion appear in qa_plan_final.md?](09-how-does-suspicion-appear-in-qa-plan-final.md)) unless this round overturns that.
- 2026-08-28: Round 1 Q1–Q5 not selected. Operator: “deprecate the fine” (read as Refine), always regenerate because defect PRs need refetching, mint a new run id every time, make it simpler. Round 2 disambiguates what is deprecated vs which tree gets a new run id. Ticket 07 already re-dispatches GitHub on live Refine, so PR refetch alone does not require regenerate. CONTEXT.md: Refine is not regenerate (hand-edits stay; evidence-hash no-op). defects-analysis today overwrites `output/defects-analysis/<ISSUE_KEY>/` and `FINAL_EXISTS` → `use_existing` (no refetch). Map Notes: change defects-analysis only if a tiny handoff artifact is missing.
- 2026-08-28: Round 2 agreed. Q6: deprecate Refine **as defects-analysis re-entry** — `--refine` in that case **redirects to regenerate** (new QPO run). `--refine` otherwise stays for late GitHub / Figma / hand-edits (not option 2 kill-Refine). Q7: defects-analysis **gets timestamped run ids**; a newer DA run mints a new id; that layout must not change QPO’s non-DA Refine path. Round 3 probes the redirect mechanism, whether the new QPO run **reads** the report, hand-edits, and that this map owns the DA run-id layout (Notes currently say tiny handoff only). Frozen-bound `--refine` still recaptures neither (ticket 07) — live DA must not redirect a frozen run into a live generate.
- 2026-08-28: **Q6 revised (operator).** Do not take Round 2 Q6 as “defects-analysis causes a new QPO run.” DA should only analyze defects and stay **independent of QPO**; QPO remains QPO. Round 2 Q8–Q11 (redirect mechanism, QPO reading the report because DA drove regenerate, hand-edits on that path) are void. Q7 (DA timestamped run ids, QPO non-DA path unchanged) still stands until retracted. Round 4 re-asks the QPO↔DA relationship.
- 2026-08-28: Q6 follow-up. Operator: if the defect PR is already consumed in QPO, refetching DA is duplicate. Fact: in-tree defect PRs are already [[Generator-visible]] GitHub ([Which defect-linked PRs become generator-visible evidence?](06-which-defect-linked-prs-become-generator-visible.md) / [Must Refine re-search GitHub after a successful plan?](07-must-refine-research-github-after-a-successful-plan.md)); DA `pr_links` / section 6 are the same identities. Unique DA payload is residual-risk / P0 prose (no failure-mechanism field). QPO must not invoke DA (independence). Round 4b asks whether duplicate **PRs** means no ingest, or prose-only consume, or “only unconsumed PRs” (that last conflicts with ticket 06 / belongs on ticket 11).
- 2026-08-28: Round 4b agreed Q6 **option 1 — no ingest.** QPO never reads `output/defects-analysis/`, never invokes DA, never mints a QPO run from a DA report. In-tree defect PRs are GitHub’s. Residual-risk / P0 prose stays with gap-miner / humans. Q1–Q5 (path, files, hash, dispositions) are void. Destination must drop “re-enter through Refine.” Round 5: DA run ids (Q7) vs this map; ticket 11 re-scope is a consequence (drop report-path ingest).
- 2026-08-28: Round 5 agreed Q12 **option 3** — DA timestamped run ids are **out of this map** (later DA effort). Resolved. Destination rewrite + ticket 11 drops report-path ingest.
