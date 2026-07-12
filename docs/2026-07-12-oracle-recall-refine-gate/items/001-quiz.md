# Item 001 Quiz — Refine UX-evidence gate (ADR-0016)

Non-blocking comprehension check. Source: `items/001-spec.md`, `items/001-review.md`,
`docs/adr/0016-refine-mirrors-phase-0-5-ux-gate-figma-pending-cleared-on-arrival.md`.

---

## Q1 — What changed, and what exact bug did it close?

**EN:** Before item 001, `runRefine` (`refine.mjs:692-697`) cleared the `figma-pending`
PROVISIONAL marker unconditionally after ANY successful refine. Describe the exact silent
failure this caused, and the two structural changes (gate placement + clear mechanism) that
close it.

**中文:** 在 001 之前，`runRefine`（`refine.mjs:692-697`）在任何一次成功的 refine 之后都会
无条件清除 `figma-pending` PROVISIONAL 标记。请描述这造成的具体静默失败，以及修复它的两处
结构性改动（gate 的位置 + 清除机制）。

---

## Q2 — Key decision vs. rejected alternative

**EN:** The ADR's central decision is the **Clear-on-arrival contract**: `figma-pending` is
cleared by observed Figma evidence arrival and nothing else, via the pure predicate
`shouldClearFigmaPending({markerPresent, captureArrived})`. What was the rejected alternative
theory, and why was it false?

**中文:** ADR 的核心决策是 **Clear-on-arrival contract**：`figma-pending` 仅在观测到
Figma 证据到达时才被清除，通过纯谓词 `shouldClearFigmaPending({markerPresent, captureArrived})`
实现。被否决的替代理论是什么？为什么它是错的？

---

## Q3 — How would you break it?

**EN:** Name one concrete code change to `refine.mjs` or `refineUxGate.mjs` that would
silently reintroduce the original bug (evidence-marker gets cleared without real Figma
arrival), even though `shouldClearFigmaPending` still exists in the codebase unused correctly.

**中文:** 请举出一个对 `refine.mjs` 或 `refineUxGate.mjs` 的具体代码改动，它会在
`shouldClearFigmaPending` 仍然存在于代码库中的情况下，静默地重新引入原始 bug（标记在没有
真实 Figma 到达证据的情况下被清除）。

---

## Q4 — How would you verify it?

**EN:** Name the exit-code contract this item must preserve, and one subprocess-smoke case
(from AC-13..16) that proves the gate actually halts before any disk write.

**中文:** 请说出该改动必须保留的退出码约定，并从 AC-13 到 AC-16 中举出一个能证明 gate
确实在任何磁盘写入之前就 halt 的子进程冒烟测试用例。

---

## Q5 — The 2 latent bugs caught during /ship review

**EN:** The `/ship` review round 0 caught two latent bugs before this item could merge (F1
and F2). Name both, and explain how the reviewer proved each was a genuine regression-catcher
(not a tautological test).

**中文:** `/ship` review 第 0 轮在这个 item 合并之前抓到了两个潜在 bug（F1 和 F2）。
请说出这两个 bug，并解释审阅者如何证明每一个测试都是真正能捕获回归的（而不是同义反复的测试）。

---

## Answer Key

1. **Silent failure:** an operator running `--refine` with only a non-Figma `context/`
   supplement — while Figma was still behind the `/email_only` auth wall — would pass the
   evidence-hash no-op gate, then `runRefine` unconditionally stripped `figma-pending`,
   dropping the PROVISIONAL banner (`finalPlanHeader.mjs`) and re-rendering `UX / Figma:` as
   if real evidence existed, even though none had arrived. **Fix:** (a) a new step-0.5
   UX-evidence gate is inserted strictly after the parse-lint gate (exit 4) and strictly
   before the evidence-hash no-op gate (`REFINE_NOOP` exit 0), reusing the phase-0.5 practice
   (`captureFigmaProbe` + `decidePreflight` + `FQPO_ALLOW_PROVISIONAL_UX`); (b) the marker
   clear is routed through the pure predicate `shouldClearFigmaPending({markerPresent,
   captureArrived})`, true only when both hold, replacing the unconditional clear.

2. **Rejected theory:** "a successful refine past the no-op gate means evidence changed, so a
   leftover marker is stale" — i.e., any change to the evidence set implies Figma evidence
   specifically changed. **Why false:** a changed *non-Figma* `context/` file (an operator
   supplement) is enough to pass the no-op gate while Figma remains completely unreachable, so
   unconditional clearing dropped the PROVISIONAL banner with zero Figma evidence behind it —
   exactly the silent-strip bug. The `captureArrived` input must be set only by the
   capture-arrival recognizer or a successful pass-path capture, never inferred from "some
   evidence changed."

3. Any change that decouples the commit-phase clear from a real `captureArrived` signal, e.g.:
   (a) calling `shouldClearFigmaPending` with `captureArrived: true` hard-coded or derived from
   "evidence set changed" instead of the recognizer/pass-path result; (b) running the
   capture-arrival recognizer *after* the probe instead of before, so an operator's own-Chrome
   capture gets routed through the browser probe and a probe failure masks a real on-disk
   arrival; (c) reintroducing a second, un-synced literal for the `DEFERRED EVIDENCE` sentinel
   so the recognizer's exclusion clause silently drifts from what the writer actually emits
   (this is exactly latent bug F2 below).

4. **Exit-code contract:** 3 = UX halt (parity with phase 0.5), 4 = parse-lint — the UX gate
   must never collapse into or shadow the parse-lint exit. **Smoke case:** AC-13 (smoke a) —
   marker present + no capture arrival + probe unreachable + no flag → process exits 3 with
   `HALT_UX_PREFLIGHT` in output, `qa_plan_final.md` byte-identical to baseline, and
   `task.json`'s `figma-pending` marker retained (nothing modified before the halt).

5. **F1 (AC-5, stale manifest):** `isRefineNoop` was checked against the pre-gate evidence
   manifest instead of a manifest recomputed *after* `runRefineUxGate` ran, so a gate-driven
   write (e.g. a pass-path Figma capture) could be invisible to the no-op check, producing a
   false `REFINE_NOOP` even though the marker should have cleared. **Fix:** recompute
   `postGateManifest = await buildRefineEvidenceManifest(runDir)` after the gate returns, and
   check `isRefineNoop` against that. **Proof:** the reviewer swapped the pre-fix `refine.mjs`
   into the working tree and re-ran the new regression test — it failed exactly as predicted
   (`REFINE_NOOP` fired instead of `REFINE_APPLIED`); restoring the fix made it pass.
   **F2 (AC-11, second literal):** `refineUxGate.mjs`'s `EXPECTED_CAPTURE_LINE` embedded the
   raw `DEFERRED EVIDENCE` prose substring directly instead of importing the shared
   `DEFERRED_EVIDENCE_SENTINEL` constant — a second literal that could drift from the writer's
   emitted token. **Fix:** import the constant from `uxEvidenceSentinel.mjs`. **Proof:** a
   recursive grep for the bare substring across `scripts/lib/` now returns exactly one hit (the
   constant's own definition); the reviewer swapped in the pre-fix file and the new guard test
   failed exactly as predicted, then passed again after restoring the fix.
