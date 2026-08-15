# Stage 1 E1 — scope diff

- Stage PR: https://github.com/xuyin_mstr/qa-skills/pull/700
- Base: `codex/qpo-golden-v1-unified`
- Head: `codex/qpo-golden-v1-unified-s1`
- Diff size: 84 files, 809 additions, 719 deletions. Most changed test and
  fixture lines mechanically replace the retired two-lane coordinates.

Human check: review the PR production diff and confirm it is limited to the
`golden-backtest-v1` unified-lane contract, generic configured-case
preparation/validation, canary accounting, report scoping, and removal of the
unused v2 skeleton. No orchestration phase or public command lifecycle should
be redesigned.

The PR explicitly does not run live capture, a canary, or measured trials.
