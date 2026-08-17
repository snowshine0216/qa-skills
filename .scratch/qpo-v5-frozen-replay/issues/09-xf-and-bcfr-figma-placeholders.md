# How may the adapter satisfy v5 XF and BCFR Figma without recapture?

Type: grilling
Status: open
Blocked by: 07

## Question

Given [How do golden-backtest-v1 frozen inputs project into a v5 six-family snapshot?](02-frozen-inputs-to-v5-snapshot.md): v5 `prepare` fail-closes unless every one of the six families is present. Frozen evidence has no `xf_audit.json` (only empty locked `xf_knowledge.json`), and BCFR-4963 has locked Figma N/A with no `figma_metadata` in the lock. Frames at `context/figma/frames/` also fail the v5 matcher.

If [May this experiment change the recorded v5 harness?](07-harness-change-policy.md) keeps the six-family ceiling, what may the adapter write so those two holes do not become invented evidence? Options include: a placeholder derived only from the locked empty XF projection and the locked BCFR N/A reason; changing v5 to allow a family-level N/A; or dropping XF / Figma from the required set for this replay.

## Comments

- 2026-08-17: [May this experiment change the recorded v5 harness?](07-harness-change-policy.md) resolved adapter-only. Six-family ceiling stays. Changing v5 to allow a family-level N/A, or dropping XF / Figma from the required set, is out of budget. This ticket is unblocked and is only: what placeholder the adapter may write from the locked empty XF projection and the locked BCFR Figma N/A reason.
