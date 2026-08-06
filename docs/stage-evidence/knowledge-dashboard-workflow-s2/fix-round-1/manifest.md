# Stage 2 Task 4 Fix Round 1 — Visual Evidence

Captured from the isolated fixture server at `http://127.0.0.1:4329/` with
Playwright CLI in headed Chromium on 2026-08-05. Every screenshot was opened
and inspected after capture.

| Evidence | Viewport | Verified state | SHA-256 |
|---|---:|---|---|
| `new-case-desktop.png` | 1440×1000 | Phase 0 new-case modal contains a complete governed template and Advanced evaluator JSON; Golden is absent | `5b8f058e8f12c967bca1d6cf9c9cb3d630a714e0abb9ca9f3877e82c2aacf5fd` |
| `new-case-mobile.png` | 390×844 | New-case fields remain readable and vertically scrollable without horizontal overflow | `88858e1eeac8a55792550b77951d11ef9aee0f8d0d5336e8c7c8a60f24e76eb6` |
| `saved-draft-desktop.png` | 1440×1000 | Phase 4.5 new case saves as a separate, not-enabled draft and explicitly says no pinned case changed | `0338100f2d1e97ce200aacee186ed402c02ef29ac822e8d26119a721af60d523` |
| `draft-activity-desktop.png` | 1440×1000 | Reloaded Activity shows the durable `evaluation.draft.saved` event with draft ID, actor, and `not-enabled` state | `45f068a70e4743dc8fbff0d7eb9d53cf3492257d1d6e4685d8720c9050984e76` |

The suite selector was also changed from Phase 0 to Phase 4.5 during the
headed run; the complete Advanced evaluator template and suite-specific
dataset/fields changed together before saving.
