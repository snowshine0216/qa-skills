# Stage 5 knowledge dashboard visual verification manifest

Capture completed 2026-08-06 in `Asia/Shanghai` from branch
`codex/knowledge-dashboard-apply-and-verification-s5` at source HEAD
`3a5e6d9943335f8bc30a0b180e41a1276235a143` (base
`0998dba9e60173be45850c5954ba87f6a8153bdc`). The real application route was
`http://127.0.0.1:4319/`; the repository-native isolated boundary was
`output/playwright/knowledge-dashboard-workflow/stage-5/task-5/isolated-fixture/`.
The non-protected feature worktree used by the real apply CLI was
`output/playwright/knowledge-dashboard-workflow/stage-5/task-5/feature-worktree/`.

The headed Playwright CLI session was `kd-s5-task5-final-3a5e6d99`, using
`/Users/xuyin/.agents/skills/playwright/scripts/playwright_cli.sh` version
`0.1.18`. Every reference interaction followed a fresh `snapshot`. Desktop was
1440×1000; mobile was 390×844 with reduced motion. The final session reported
0 errors and 0 warnings, and every recorded local request completed with
200/201/202.

## Approved workflow matrix

| State | Capture | View | Real interaction and inspection observation | Diagnostics | Source |
|---|---|---|---|---|---|
| Awaiting apply | `desktop-dark-awaiting-apply-panel.png` | 1440×1000, dark, no-preference | Edited the governed Phase 4.5 case, saved an inactive draft, replayed it, proposed it, approved promotion `706432f4-8ca0-43ec-b442-a35e788fdc30`, and copied the rendered command. The panel visibly distinguishes approval from apply, limits apply to the supplied feature worktree, and makes Active authoritative-only. Exact placeholder remains `/absolute/non-protected-feature-worktree`. Text is complete, high-contrast, and internally wrapped without horizontal clipping. | Console 0/0; POSTs 201/202; GETs 200. | `3a5e6d99` |
| Durable incomplete attempt recovery | `desktop-dark-incomplete-recovery-status-visible.png` | 1440×1000, dark, no-preference | Appended the real `prepared` event for attempt `apply-0791be655804f7f3f0626e9d32877d4f22e25fb5eb207a3d00b858d39a9ef55f`. Recovery guidance names the original canonical feature-worktree root while the generated command retains the explicit placeholder. The complete guidance, command, status and controls are visible with no overlap or hidden semantics. | Console 0/0; projection GETs 200. | `3a5e6d99` |
| Complete CLI attempt | `desktop-dark-applied-to-worktree-panel.png` | 1440×1000, dark, no-preference | Ran the real apply CLI, which returned `applied-to-worktree`; identical retry returned `already-applied`. The panel explicitly says “not authoritative” and “Active remains false”. Orange status treatment and command remain legible. | CLI exits 0; console 0/0; GETs 200. | `3a5e6d99` |
| Authoritative reconciliation | `desktop-dark-active-panel.png` | 1440×1000, dark, no-preference | Projected the applied suite into the isolated authoritative evaluation root and reloaded. The governed digest reconciled to Active only after observation. Green status, authoritative explanation and command remain readable. | Console 0/0; GETs 200. | `3a5e6d99` |
| Inventory feedback | `desktop-dark-feedback-processed.png`, `desktop-dark-feedback-needs-review-promoted-content.png`, `desktop-dark-feedback-draft.png`, `desktop-dark-feedback-rejected.png` | 1440×1000, dark, no-preference | Submitted feedback through the real modal for processed, needs-review promoted-content preview, draft and rejected records. Each success message preserves the original status and states that no knowledge/governance state changed. All modal headings, status chips and review affordances retain hierarchy; the success semantics remain visible. | Four POST `/api/feedback` responses 201; console 0/0. | `3a5e6d99` |
| Golden Plans hierarchy | `desktop-dark-golden-detail.png` | 1440×1000, dark, no-preference | Opened the dedicated catalog and BCFR-4963 detail. Deterministic origin, source snapshot, purpose/not-used-for boundary, unavailable comparison placeholder, and component hierarchy are visible without overlap. | Golden catalog/detail GETs 200; console 0/0. | `3a5e6d99` |
| Expanded and exact Golden components | `desktop-dark-golden-expanded-reference-component.png`, `desktop-dark-golden-exact-reference-viewer.png` | 1440×1000, dark, no-preference | Inspected expanded `reference-plan.md`, opened its exact viewer, pressed Escape once to restore focus to “Open exact component”, then pressed Escape again to restore focus to the BCFR-4963 source row. Content, digest, completeness and close control are visible. | Reference GET 200; focus restoration 2/2; console 0/0. | `3a5e6d99` |
| Mobile primary lifecycle | `mobile-dark-reduced-active-panel.png`, `mobile-dark-reduced-dialog-scrolled.png` | 390×844, dark, reduced | Opened the lifecycle, reached and copied the apply command, then wheel-scrolled the dialog from 0 to 1500. Document width was 390/390; dialog width 376/376; dialog height was 830 with 4109 scroll height and `overflow-y:auto`. No horizontal overflow, truncation of status semantics, or unreachable vertical content was observed. | Console 0/0; GETs 200; reduced motion true. | `3a5e6d99` |
| Post-fix mobile-light Golden affordance | `mobile-light-reduced-golden-catalog-chevron-fixed.png` | 390×844, light, reduced | Opened Golden Plans after switching to light theme. First row was x=16, width=358; chevron x=354.765625, width=3.234375, right inset 16px, vertically inside the 124.5px source-shaped row. Document width was 390/390. This closes the Task 4 deferred mobile-light gap. | Console 0/0; GET 200; reduced motion true. | `3a5e6d99` |
| Keyboard and theme parity | `desktop-light-skip-link-focus.png`, `desktop-theme-matrix.png` | desktop dark/light; keyboard | A reload followed by Tab visibly focused “Skip to content” with `href=#main`. The matrix shows Inventory, Evaluations and Golden Plans across dark/light desktop states with matching hierarchy, spacing and semantic color contrast. | Active element verified; console 0/0. | `3a5e6d99` |

## Curated contact sheets

- `apply-lifecycle.png`: Awaiting apply, durable recovery, applied-to-worktree,
  and Active. The detailed originals above remain authoritative for fine text.
- `desktop-theme-matrix.png`: Inventory, Evaluations and Golden Plans across
  dark/light desktop states.
- `mobile-reduced-motion.png`: mobile Evaluations, lifecycle, scrolled dialog,
  and dark/light Golden affordance states.

All 28 original-resolution captures and all three contact sheets were opened
with the local image viewer. Inspection covered hierarchy, clipping, overflow,
contrast, focus/status, and semantic copy. The working originals, trace,
snapshots, transcript, console/network logs, apply logs, fixture state and
geometry diagnostics remain under
`output/playwright/knowledge-dashboard-workflow/stage-5/task-5/`.

## Focused regression evidence

`npx playwright test tools/knowledge-dashboard/test/browser/dashboard.browser.test.mjs tools/knowledge-dashboard/test/browser/designParity.browser.test.mjs --workers=1 --grep "PW-EVAL-016|Golden Plans keeps the mobile catalog affordance aligned with source shape|Golden Plan detail exposes expanded components and restores focus through its exact viewer|Golden Plan detail owns only the latest pending case request|artifact feedback keeps a newer edit when an older request completes"`
passed 26/26 (the isolated feature worktree and source tree each supplied the
same committed tests). This covers lifecycle, mobile affordance, modal focus,
and async ownership.
