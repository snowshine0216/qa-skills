# Stage 1 Verification — Shell, Theme, Help, and Modal Foundation

**Branch:** `codex/knowledge-ops-design-source-s1`

**Design contract:** `knowledge-ops-console` / `2026-08-04-v1`

**Verified:** 2026-08-04

**Shipped:** PR [#634](https://github.com/xuyin_mstr/qa-skills/pull/634), squash merge `daba5123b595ef0f2366ded43f6555a9eea4fb85`

## TDD evidence

- State/theme red: four assertions failed because the five navigation IDs, initial state, modal stack transitions, shortcut predicate, and accessible theme label did not exist.
- State/theme green: 29/29 focused tests pass after adding immutable state transitions and explicit theme behavior.
- Browser contract red: all seven Stage 1 IDs initially failed because production had no design root, five-destination shell, persistent icon toggle, or focused Help dossier.
- Fixture red/green: browser loading exposed missing referenced knowledge content and an invalid Markdown proposal shape; tracked fixture content and the JSON proposal now satisfy the real server readers.
- Headed regression red: ordinary `keyboard.type()` produced `yrevocer daolpu` because rerendering reset the caret on every key.
- Headed regression green: input focus and selection are restored after immutable rerenders; both `pressSequentially()` and the visible CLI journey preserve `upload recovery` in order.
- Visual red/green: initial shell and Help captures exceeded the source-of-truth thresholds; production structure, tokens, geometry, deterministic source display, and responsive rules now pass the oracle comparisons.

## Automated verification

| Check | Result |
|---|---|
| Pure shell/theme state | 2 files passed, 29 tests passed. |
| Dashboard unit surface | 21 files passed, 114 tests passed. |
| Static server and asset contract | 1 file passed, 9 tests passed. |
| Desktop MX-01 Stage 1 contract | 7/7 passed, zero retries. |
| Mobile MX-04 Stage 1 contract | 7/7 passed, zero retries and no body overflow. |
| Combined result manifest | 14/14 entries passed across MX-01 and MX-04. |
| Patch hygiene | `git diff --check` exited 0. |
| Full repository release gate | Vitest: 1,505 files passed, 17,643 tests passed, 12 skipped; isolation: 12 suites; Bats: 151 tests with 2 intentional skips; cleanup: 13 passed. |

`PW-SHELL-001` compares the isolated header and navigation against the committed oracle with the design's `0.15` per-channel antialias threshold and at most `0.5%` changed pixels. `PW-HELP-001` applies the stricter `0.1%` modal threshold. Both pass on desktop and mobile.

## Browser evidence

| State | Artifact | Inspection |
|---|---|---|
| Desktop dark shell | `output/playwright/knowledge-ops/v1/production/stage-1-shell-MX-01.png` | Five destinations, wide header, global search, theme icon, and Help match the oracle; no overlap or clipping. |
| Desktop light shell | `output/playwright/knowledge-ops/v1/production/stage-1-shell-light-MX-01.png` | Explicit light theme remains legible and causes no shell geometry shift. |
| Mobile dark shell | `output/playwright/knowledge-ops/v1/production/stage-1-shell-MX-04.png` | Header actions and wrapped navigation remain reachable with no horizontal overflow. |
| Desktop Help | `output/playwright/knowledge-ops/v1/production/stage-1-help-MX-01.png` | Complete site introduction, local retrieval boundary, focused Close control, and internally scrollable dossier are visible. |
| Mobile Help | `output/playwright/knowledge-ops/v1/production/stage-1-help-MX-04.png` | Near-full-width sheet retains actions and exact accepted Help content without clipping. |
| Machine manifest | `output/playwright/knowledge-ops/v1/results.json` | Fourteen Stage 1 matrix executions report `passed` with retry `0`. |

The final screenshots were opened at original resolution. A fresh headed `playwright-cli` session opened Help with current snapshot references, verified Escape restoration, invoked `Meta+K`, typed a multi-word query sequentially, and re-snapshotted the filtered state. Console output reported `Total messages: 0 (Errors: 0, Warnings: 0)`.

## Milestone result

Production now opens in dark mode with exactly five destinations, persists both explicit themes through an icon-only accessible control, routes `Ctrl/Cmd+K` to Inventory search from every destination, and provides a focused, inert-background Help dossier that matches the committed interactive HTML on desktop and mobile. The modal/focus foundation is ready for Stage 2 artifact and nested reference viewers.

Release `0.16.13.0` passed all four repository gates. The pre-redesign 17-case browser file is confined to the `compatibility` project so it is not multiplied by the new matrix; its release-tab selectors are retired incrementally as Stages 2–6 replace those workflows with their owned `PW-*` contracts.
