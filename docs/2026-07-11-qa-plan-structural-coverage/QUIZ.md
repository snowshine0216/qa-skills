# QUIZ index — run 2026-07-11-qa-plan-structural-coverage

Per-item quizzes (non-blocking comprehension gate; answers in each file):

- [items/001-quiz.md](items/001-quiz.md) — structural coverage pipeline: preflight/provisional semantics, T0–T3 routing + parity-map accretion, strict-grammar refine gate, merge-audit chain, judge trust gate.

Cross-cutting questions (single-item run — the item quiz covers the surface; one run-level question):

**QX.** Five plan amendments (2.2b, 2.5b, 3.4b, 5.4b, 5.5b) were added mid-run. What single failure pattern do four of them share, and what does that imply about reviewing generated plans?
**QX（中文）** 运行中追加了五个计划修正案，其中四个共享同一种失败模式——是什么？这对审查生成的实现计划意味着什么？

**AX.** Each closed a spec requirement that existed in prose but had NO implementing task (CS resolution at expansion; budget-aware lens demotion as code; 5b merge surfacing; refine spine refresh) — plus 5.4b fixed a spec-vs-reality mismatch (leading tags) that only a mandated real-artifact check caught. Implication: plan review must trace every spec MUST to a named task (and to a real artifact where the spec asserts facts about production data); "the plan mentions it" ≠ "a task builds it".

Next: take the quiz, then review the feature-branch PR (URL in PROGRESS.md final block).
