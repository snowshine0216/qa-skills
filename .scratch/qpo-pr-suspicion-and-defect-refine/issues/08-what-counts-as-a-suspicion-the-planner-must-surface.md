# What counts as a suspicion the planner must surface?

Type: grilling
Status: resolved
Blocked by: 01, 03, 04

## Question

The motivating miss mixed several shapes: fallback without a negative/sentinel case, missing regression tests on the fix PR, a cross-repo contract (`pageCacheInfo` in another repo), authoring vs consumption surface mismatch, combined state transitions (“report filter or selector”), and a syntactic timestamp oracle.

Which of those is **in-scope planner work** this map must detect or require, vs QE reminder only, vs out of scope (product-code / SE review)?

Resolve a closed list of finding kinds, with: required evidence (diff hunk, missing test file, Jira AC, nothing — agent judgment is not evidence), and whether each kind **adds a scenario**, **blocks promotion**, or **warns**. Name the glossary term in the same answer so `CONTEXT.md` can take it. Do not keep “suspicious part” as the standing phrase.

## Answer

**Glossary term: [[Change-impact finding]]** (`CONTEXT.md`). A planner-surfaced, evidence-backed obligation from [[Generator-visible]] [[GitHub change impact]] that the promoted `qa_plan_final.md` must carry as distinct coverage. Do not say “suspicious part.” Do not reuse `risk_vector` or `change_id`.

**Closed kinds**, bound to existing `github_traceability_*` columns. Not the BCIN-9016 anecdote list.

| Kind | Mint column | Plan must carry | Merged | Open |
|---|---|---|---|---|
| **Named-coordinate drop** | `surfaces` | Distinct executable coverage for each GitHub-named **Surface coordinate** and/or authoring or consumption mode, **or** a justified Out of Scope for that coordinate. Not an `Applies to:` line — Dynamic-template-v5 does not require one; the claim vehicle is [How does suspicion appear in qa_plan_final.md?](09-how-does-suspicion-appear-in-qa-plan-final.md). | **Block** if neither | Warn |
| **Collapsed transition** | `state_transition` | One scenario per distinct GitHub-named transition (not a cross-product). Empty `—` does not mint. | **Block** if those transitions remain OR-combined in one title | Warn |
| **Unbound oracle** | `regression_oracle` | Every scenario that claims that GitHub-named changed condition binds the GitHub-named oracle (source/format/sentinel), not a syntactic stand-in. Strengthen in place; add a scenario only if nothing claims the condition. | **Block** if any claiming scenario still uses a stand-in | Warn |
| **Unexercised fallback** | `changed_condition` / `boundary` | Its **own** executable negative/sentinel scenario for that fallback branch — not a clause buried in a happy-path oracle. | **Block** if missing | Warn |

**Not this list.** Missing product-test file → [What unit-coverage suggestions must the planner emit?](14-what-unit-coverage-suggestions-must-the-planner-emit.md). Cross-repo type contract (`pageCacheInfo`) stays map Out of scope.

**Mint.** Citeable non-empty `github_traceability_*` cell for that kind’s column. `github_diff_*` / hunk may quote as backing, never as a second mint. Jira AC cannot mint. A missing test file cannot mint. Agent judgment cannot mint. Empty `—` means “this shape was not in the diff.” Filter vs selector is not collapsed-transition on BCIN-9016 PR-1655 (`state_transition` is the store-copy / omitted-field drop); spine/ledger still owns distinct dimension values.

**Open vs merged.** Open in-tree rows mint the same kinds (feature under development) and **cannot hard-fail** promotion. After merge, live Refine re-searches; a now-`merged` row can block. Closed-unmerged mint nothing (no row).

**Justified Out of Scope** (named-coordinate drop only). Must address that specific GitHub-named coordinate. Allowed: Jira/design “not this feature,” [[Unsupported execution unit]] (iServer / Workstation / native apps), operator override that names the coordinate and why. **Not allowed:** a global consumption lock, “browser harness can’t open `/edit`,” planner convenience. How the OOS row is typed is ticket 09.

**Not this ticket.** Appearance in `qa_plan_final.md` is ticket 09. Automation section is [How is the Automation section distinct from EndToEnd?](13-how-is-the-automation-section-distinct-from-endtoend.md). Defects-analysis ingest is [How does a defects-analysis report re-enter Refine?](10-how-does-a-defects-analysis-report-re-enter-refine.md).

## Comments

- 2026-08-28: claimed for frontier grilling (wayfinder session continuing `docs/handoffs/2026-08-28-qpo-pr-suspicion-and-defect-refine.md`). Round 1 in progress. Appearance stays [How does suspicion appear in qa_plan_final.md?](09-how-does-suspicion-appear-in-qa-plan-final.md). Missing product-test rows stay [What unit-coverage suggestions must the planner emit?](14-what-unit-coverage-suggestions-must-the-planner-emit.md). Automation vs EndToEnd stays [How is the Automation section distinct from EndToEnd?](13-how-is-the-automation-section-distinct-from-endtoend.md).
- 2026-08-28: Round 1 agreed Q1 option 1 (**Change-impact finding**). Q2 option 1 (four coverage kinds bound to existing columns: named-coordinate drop, collapsed transition, unbound oracle, unexercised fallback; missing test file stays ticket 14; cross-repo contract stays map Out of scope). Q3 option 1 (GitHub change impact only; Jira AC cannot mint; missing test file cannot mint). Q4 option 1 (blocking is in the toolbox for dropped GitHub-named coverage; reminder-only never halt). Q5 option 1 (open PRs mint the same kinds). Round 2 probes add/block/warn per kind, open-PR blocking, empty-cell mint, and justified Out of Scope.
- 2026-08-28: Round 2 agreed Q6 option 1 (open PRs add the same coverage, warn if dropped, cannot hard-fail; merged rows can block after Refine). Q7 option 1 except the named-coordinate row must not assume `Applies to:` (operator: simplified may no longer have that line). Q8 option 1 (empty `—` cell does not mint; `github_diff_*` / hunk is backing only). Q9 option 1 (OOS must address that specific GitHub-named coordinate; a global consumption lock is not a waiver). Round 3 restates named-coordinate drop against the simplified contract.
- 2026-08-28: Round 3 agreed Q10 option 1 (named-coordinate drop is distinct executable coverage for each GitHub-named surface/mode, or justified OOS; not an `Applies to:` line; claim vehicle is ticket 09). Resolved.
