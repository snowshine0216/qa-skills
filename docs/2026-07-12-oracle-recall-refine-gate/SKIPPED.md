# SKIPPED — out-of-scope items

## Operator-triggered full acceptance re-run (source spec §8, §9 item 4 tail)

**Blocker.** The source spec's §8 acceptance and §9's final rollout step are, by the operator's
own words, "**Operator-triggered** full acceptance re-run (not part of this change's CI)." It
requires a live end-to-end regeneration of BCIN-8337
(`--confluence-url` page 6441893983, `STRATEGY_KNOWLEDGE_AUTO_PROMOTE=false`), a fresh re-score
against the two-part recall criterion (structural PASS/FAIL + raw-percentage trend), and then a
**real `--refine` late-Figma leg after an authenticated Figma capture** — which itself needs an
operator to clear the `/email_only` auth wall (capture is explicitly not automated; source spec
non-goals + `references/ux-evidence-preflight.md`). None of this is reachable from an autonomous
CI-shaped run: it needs operator-supplied credentials/environment, a manual authenticated Figma
session, and an explicit operator trigger.

**What autodev DOES deliver toward it:** all three IN items land with their unit + subprocess-smoke
suites green, and item 002's live-but-cheap calibration replay (rubric v3 × pinned snapshots ×
real judge → agreement ≥ 90%, `trusted: true`) certifies P1a inside CI. That is the in-scope
certification; the full regen is the operator's confirmation on top of it.

**Recommended unblock path.** After the feature branch merges, the operator runs the regen +
re-score + authenticated `--refine` leg per source spec §8, records the structural verdict and raw
recall % in an `ACCEPTANCE-RUN-<date>.md` under `output/qa-plan-orchestrator/BCIN-8337/eval/`, and
reports residual spine-gap leaves (e.g. the metric-data-type matrix) as a **named list** — never
blended into the pass criterion (source spec §Scope boundary + §10 "Spine-missing dimensions").
