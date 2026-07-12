# QUIZ — oracle-recall-refine-gate

Comprehension quizzes for the 3 merged IN items of this run. Non-blocking — see note at the
bottom.

## Per-item quizzes

| item | quiz | topic |
|------|------|-------|
| 001 | [items/001-quiz.md](items/001-quiz.md) | Refine UX-evidence gate (ADR-0016) — arrival-gated `figma-pending` clear, gate ordering, exit 3 vs 4, the 2 latent bugs (stale-manifest false no-op, second sentinel literal) |
| 002 | [items/002-quiz.md](items/002-quiz.md) | Rubric v3 + calibration pinning (ADR-0017) — 3 rubric rules, frozen plan-snapshot + separate replay judge over all labeled rows incl. negative control, the evidence-bypass latent bug, live 83.3% replay |
| 003 | [items/003-quiz.md](items/003-quiz.md) | `Iterates:` grammar chain (ADR-0018) — declaration grammar byte-pinned to rubric v3 rule 3, parser-lenient/validator-strict, per-value proof closing P1b, the duplicate-title latent bug |

## Cross-cutting questions

These span two or more items and aren't covered by any single per-item quiz.

### CC1 — The 002↔003 grammar-coupling recall-credit loop

**EN:** Item 002's rubric v3 rule 3 and item 003's parser/drafter both render the literal
`- Iterates: <dimension-id> = <value>; <value>; …`. These landed in separate PRs (#322, then
#323). What would happen to the recall-credit loop if the two literals silently drifted apart
after merge, and what mechanism makes that drift structurally hard rather than relying on
two authors remembering to keep them in sync?

**中文:** item 002 的 rubric v3 rule 3 和 item 003 的解析器/起草器都渲染同一个字面量
`- Iterates: <dimension-id> = <value>; <value>; …`。它们落在两个不同的 PR 里
（先 #322，后 #323）。如果这两处字面量在合并后悄悄产生偏差，recall-credit 闭环会发生
什么？什么机制让这种偏差在结构上就很难发生，而不是依赖两位作者凭记忆保持同步？

### CC2 — Why the live 83.3% calibration replay is NOT a CI blocker

**EN:** Item 002's live replay run measured 83.3% agreement, below the 90%
`AGREEMENT_THRESHOLD`, yet item 002 merged and the run's PROGRESS.md marks it fully done. Why
doesn't a sub-threshold live measurement block merge here, and where in this run's docs is
that boundary explicitly drawn?

**中文:** item 002 的实测 replay 一致率是 83.3%，低于 90% 的 `AGREEMENT_THRESHOLD`，
但 item 002 依然合并了，且本次运行的 PROGRESS.md 标记它已完全完成。为什么一次低于阈值的
实测结果在这里不会阻塞合并？这条边界在本次运行的文档中具体画在哪里？

### CC3 — What the doc-sync gate caught on item 001

**EN:** `run-doc-sync` round 0 FAILed before this run could close out. What exactly was
missing, in which two files, and why didn't item 001's own grill/ADR/CONTEXT.md pass already
catch it?

**中文:** `run-doc-sync` 第 0 轮在本次运行收尾前 FAIL 了。具体缺失的是什么？在哪两个文件里？
为什么 item 001 自己的 grill / ADR / CONTEXT.md 环节没有提前抓到这个问题？

### CC4 — Why item order was locked 001→002→003 despite zero cross-imports

**EN:** The dependency scan found all 3 items code-independent with zero cross-imports, yet
the run still locked a strict 001→002→003 order. What real (non-import) dependency made the
order matter, and what would have broken if 003 had been attempted before 002 merged?

**中文:** 依赖扫描发现这 3 个 item 在代码上互相独立、零交叉 import，但本次运行仍然锁定了
严格的 001→002→003 顺序。是什么真实存在（但不是 import 层面）的依赖让顺序变得重要？
如果在 002 合并之前就尝试实施 003，会出什么问题？

---

## Cross-cutting Answer Key

**CC1:** If the two literals drifted (e.g. someone edited the drafter's grammar string but not
the rubric's, or vice versa), the judge would credit declarations the drafter never actually
produces (or refuse to credit declarations the drafter correctly produces), silently breaking
recall scoring without any test noticing — exactly the kind of drift ADR-0018 calls out as
"zero drift tolerance." The mechanism that prevents this structurally is
`phase4Contract.matrix.test.mjs`'s `canonicalGrammarLine()` helper: it extracts the canonical
`Iterates:` line **at runtime** from the merged rubric (`goldenOracle.md`, item 002's source of
truth) and asserts `toContain` against `phase4a.mjs`, `phase4a-contract.md`, and `phase4b.mjs`
(item 003) — a live cross-file check on every test run, not four independently retyped
literals. `run-final-verify.md` additionally re-confirmed this via direct hexdump/md5 across
all three rendering sites on the integrated branch (identical trailing bytes for U+2026, same
trimmed-line md5).

**CC2:** Item 002's AC-14 ("live-but-cheap certification") is explicitly the **P1a**
in-CI-reachable certification — proving the *mechanism* (separate replay, pinned snapshot,
negative control, mandatory verdict) is correctly built and unit/pr-review verified. The
**full operator-triggered acceptance re-run** (a live end-to-end BCIN-8337 regeneration,
re-score, and authenticated `--refine` Figma leg) is a named, explicit non-goal of this
autodev run — see `SKIPPED.md`: "Operator-triggered full acceptance re-run... None of this is
reachable from an autonomous CI-shaped run: it needs operator-supplied credentials/
environment, a manual authenticated Figma session, and an explicit operator trigger." The
83.3% single-trial live number is recorded as an operator follow-up note in `PROGRESS.md`'s
event log ("mechanism is proven, live cert is not yet achieved... Follow-up chip filed for
rubric-rule-2 tuning + re-run"), not as a merge gate.

**CC3:** `run-doc-sync` round 0 found two reference docs still describing the OLD, pre-item-001
unconditional-clear behavior: `skills/qa-plan-orchestrator/references/ux-evidence-preflight.md`
(missing the new "Refine leg" section entirely) and `skills/qa-plan-orchestrator/SKILL.md`'s
`## Pre-flight` section (which still said the marker is cleared "until a later `--refine` run
supplies real evidence" — the exact old framing this item replaced). Item 001's own grill/ADR
pass covered `CONTEXT.md` glossary terms and the new `ADR-0016` file, but did not sweep the
*existing* reference docs that described the pre-change behavior in prose — that cross-check is
`run-doc-sync`'s specific job (a dedicated run-level gate, separate from each item's own
grill), and it caught the gap before close-out. Fixed via commit `f7db36a6`
(additive prose only, no re-grill needed), then re-checked PASS.

**CC4:** The non-import dependency is the **grammar byte-identity contract**: item 003's
drafter/parser/contract must render the `Iterates:` grammar byte-identical to item 002's
rubric v3 rule 3, and item 003's `phase4Contract.matrix.test.mjs` extracts that canonical line
*from the already-merged* `goldenOracle.md` at runtime. If 003 had been attempted before 002
merged, there would be no merged rubric v3 rule 3 to extract the canonical line from — 003
would either have to hard-code its own copy of the grammar string (recreating the exact
two-literals-drift risk item 002/003 together were designed to prevent) or block on an
unmerged dependency, defeating the "zero cross-imports, code-independent" property the
dependency scan otherwise relies on for parallelizable ordering.

---

**Note:** These quizzes are a non-blocking comprehension gate for the operator. Take them now,
or at the next weekly review — nothing in this run's merge/ship status depends on completing
them.
