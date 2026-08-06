# Knowledge dashboard workflow — Stage 3 evidence

This evidence set records the evaluation lifecycle on source commit `cdaa8ad873d332ecf4c86666a6a5c551e3ba8005` using the real Knowledge Ops dashboard in a headed Playwright session.

It accompanies [Stage 3 PR #651](https://github.com/xuyin_mstr/qa-skills/pull/651). The complete repository gate passed at pre-delivery head `d7b3f69fba29614e2465c350fd6eb126379b7e49`; the manifest keeps that nonvisual verification head distinct from the exact visually captured source commit.

## Curated captures

- `evaluation-lifecycle-desktop.png` — governed case lifecycle at 1440×1000 in the dark theme.
- `draft-replay-result.png` — inactive draft with a matching completed, passed replay.
- `promotion-review.png` — terminal approval visibly pending apply and explicitly not active.
- `evaluation-mobile-light.png` — draft editor controls at 390×844 in the light theme.
- `evaluation-mobile-light-identity.png` — supplemental mobile editor top showing read-only Case ID and disabled Suite.
- `successor-draft-editor.png` — changes-requested revision seeded from its predecessor and edited in place.
- `successor-draft-saved.png` — newly saved latest successor, gated on its own replay before promotion.

## Observed behavior

- The first inactive draft replayed to `Completed` / `Passed` and became eligible for review.
- Requesting changes exposed `Revise draft`; the revision editor preserved the predecessor Query and retained an immediate replacement value while focused.
- The saved successor (`1ff8c83b-f45f-43de-b08f-2881b79dc368`) supersedes `0fad672c-9231-4986-bcff-265b2bf5c351`; API evidence reported the predecessor as `is_latest: false` and the successor as `is_latest: true`.
- The successor replayed to `Completed` / `Passed`, and terminal approval remained `Pending apply` / `Approved, not active`; the governed Query stayed unchanged.
- At 390×844, Case ID remained read-only, Suite remained disabled, and Advanced evaluator JSON, validation guidance, and Cancel/Save actions were reachable without horizontal overflow.
- Escape closed the lifecycle dialog and restored focus to the originating synthetic-grid case row.
- Desktop and mobile checks found no horizontal document or dialog overflow, and the browser console remained at 0 errors / 0 warnings.

Every PNG was inspected at original resolution. The two mobile captures jointly preserve the complete responsive-editor claim: identity at the top and Advanced JSON/validation/actions at the bottom. See `manifest.json` for per-capture metadata, `commands.txt` for the capture procedure, and `SHA256SUMS` for integrity verification.
