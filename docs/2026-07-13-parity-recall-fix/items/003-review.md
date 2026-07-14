Verdict: PASS-WITH-NITS
Source: /ship steps 8+9 (pre-landing code review + silent-failure hunter + adversarial review; 2 rounds)
Subagents: pr-review-toolkit:code-reviewer, pr-review-toolkit:silent-failure-hunter, general-purpose adversarial (all sonnet)

## Round history
- Round 1 (BREAKS): sticky-mode/flag-flip baseline corruption + stale shard attempt inflation
  (adversarial, reproduced), postValidatePhase4c round-counter bug (code review), failed shards
  folded in silently (hunter), cross-shard title collisions crashing 4c (adversarial);
  + new_applies_to unapplied, zero-groups resume/archive mismatch, disposition membership,
  shard ceiling, ITERATES regex anchoring, fixture-header consistency
  → fix round 1 (3fb7683e…3fb62890 + ADR 0021 amendment 5c559d7b). The fixer self-caught an
  incomplete mode-stamp application (3 residual env-read sites) before shipping it.
- Round 2 (re-review): all round-1 fixes verified (code reviewer: subprocess test genuinely
  discriminating; hunter: repro re-runs); new findings — poison-cache wedge (hunter), run.sh
  unstamped env fallback + rename-uniqueness collision + residual live-env default (adversarial)
  → fix round 2 (c8bcb1cd, 1c967750, d35b4d71, 0e0f73d3, e5ec6d61, f27a4864).
- Round 3 (targeted adversarial re-verification): A/B/C closed; poison-cache repair bounded
  (2 attempts per cycle, ceiling halts, archived files can't re-throw); no stranding.
  Verdict: CLEAN.

## Remaining findings — nits/accepted residuals (recorded)
- Bare `runPhase.mjs phase4c` CLI invocation is not stamp-gated node-side (run.sh gate is the
  guard). (P2, recorded)
- Poison-cache repair archives all group files → one poison group re-buys good siblings. (P2 cost)
- G2 steps-identical rule agent-judged with downstream nets — by design (grill RD-adjudicated).
- Iterates-above-Applies-to insertion order when survivor lacked Iterates — parse-lint tolerated.

Zero open blockers. Zero open latent bugs. Full vitest 6514 + bash 83/83 green after round 2.
