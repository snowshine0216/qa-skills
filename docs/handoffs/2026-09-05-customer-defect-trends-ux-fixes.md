# Handoff — Customer Defect Trends UX fixes

## Goal

Ship the locked prototype A hybrid on `:4320`: paper type, brace customer names, log ranking, tabbed calendar with chronological trend, no Standing section, overlay clerk with independent scroll / group-by / LLM draft prefill.

Plan: [plans/2026-09-05-customer-defect-trends-ux-fixes.md](../../plans/2026-09-05-customer-defect-trends-ux-fixes.md). Prototype: [.scratch/customer-defect-trends/prototypes/12-ux-fixes/](../../.scratch/customer-defect-trends/prototypes/12-ux-fixes/).

## Stage status

- Plan: [plans/2026-09-05-customer-defect-trends-ux-fixes.md](../../plans/2026-09-05-customer-defect-trends-ux-fixes.md)
- Just closed: **Dashboard readability follow-up** on `wayfinder/customer-defect-trends-charts-s4`.
- Next: PR this branch into `wayfinder/customer-defect-trends`, then `/stage-done` or a single UX-fix PR.
- Remaining after that: run `draft-overlays` for the unlabeled 938 (batched 25) + orchestrator dispatch + `--resume` so clerks can stamp without reading each ticket
- Integration branch: `wayfinder/customer-defect-trends` (worktree `/Users/xuyin/.grok/worktrees/repository-qa-skills/2026-09-04-87d0fc68`)

## Branch + PR

- Branch: `wayfinder/customer-defect-trends-charts-s4`
- PR: none yet
- Do not mix unrelated dirty files (`.superpowers/sdd/`, `output/verification/`, inventory JSON)

## Environment & ports

- Live product: `http://127.0.0.1:4320/` and `http://127.0.0.1:4320/overlay`. Restarted after this implementation. Refresh 938 + `project` 2026-09-05. `live/issue-preview.json` present. Customer ranking no longer has a `}` bar.
- Prototype 12: `http://127.0.0.1:4321/?variant=A`
- Production output: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends`
- `drafts/` still empty until `draft-overlays` is dispatched
- Customer Defect Triage `:4319` untouched

## Done (with evidence)

- [x] Stage 1 — brace parse, `live/issue-preview.json`, log full-width customer bars, paper + Source Serif 4 / Source Sans 3 / IBM Plex Mono. Vitest parse 15, preview 8–9, refresh, render-rank, isolation. Parent re-ran: 35 passed.
- [x] Stage 2 — calendar tabs + trend (axes, click tooltip), no Standing on `/`, RCA class opens bucket, Summary/Customer/Status columns. Parent re-ran: vitest 43, Playwright 19, `rg repeat(3)` and `Standing Defect Release` in static both empty.
- [x] Stage 3 — overlay independent scroll, summary/status/customer, group-by default on. Parent re-ran: overlay vitest 21, Playwright 21.
- [x] Stage 4 — `draft-overlays` batches 25, `--resume` per-key drafts, judger-feedback on edited stamp, clerk prefill. Parent re-ran: overlay/spawn/accept/feedback 31, Playwright 22 including stamp-without-typing.
- [x] Full skill vitest: **48 files / 324 tests passed**.
- [x] Live `refresh` + `project`: 938 records; customer bars are brace names; no `}` bar; preview 938 entries.
- [x] Readability follow-up: compact all ranking bars, widen bucket Summary, dual-axis volume trend (`Generated` 150 / `Fixed` 50), hover/focus tooltips, click/keyboard drill-down, and lead-time range `25.10`–`26.10` with one-decimal days.
- [x] Readability verification: **50 files / 406 Vitest tests passed** and **32 Playwright tests passed** at desktop and 390px mobile widths. Final code review found no critical or important issues.
- [x] Browser evidence: `output/playwright/customer-defect-dashboard-after/`.

## Remaining (ordered)

- [x] Eyeball `http://127.0.0.1:4320/` at desktop and mobile widths.
- [x] Eyeball trend tooltip and bucket drill-down interactions.
- [ ] Eyeball `http://127.0.0.1:4320/overlay` (independent scroll, group-by, status)
- [ ] `draft-overlays` without `--key` then orchestrator dispatch + `--resume` so 938 drafts exist
- [ ] PR `wayfinder/customer-defect-trends-ux-s1` → `wayfinder/customer-defect-trends` (or `main`). Do not add unrelated dirty paths.
- [ ] Optional: break `parse.mjs` ↔ `pii.mjs` import cycle (tests pass; left as-is)

## Deviations

- All four stages implemented on **one** branch (`ux-s1`) this session instead of four PRs.
- Calendar tabs are `role="group"` + `aria-pressed` (not `tablist`) so axe stays clean.
- IBM Plex Mono vendored from fontsource `@5.2.5` (`@5.2.8` 404).
- Lead trend uses real escalated median, not the prototype’s 0.82 fake.
- Static copy never contains the string “Standing Defect Release”.
- `parseAffectedCustomerNames` now delegates to `parseCustomers` (cycle with `pii.mjs`).

## Awaiting human confirmation

- Live eyeball of `:4320` manager + overlay (Stage 2/3 E rows). Evidence screenshots not yet captured under `docs/handoffs/evidence/customer-defect-trends/ux-s*`.

## Gotchas & landmines

- Follow the locked prototype. Do not reintroduce `repeat(3, …)` or `max-width: 160px` on bars.
- Names/summaries live on `live/` + UI only. Records still forbid `summary`.
- Overlay drafts are not chart state. `draft-overlays` still prints `SPAWN_MANIFEST:` and stops.
- GET `/` must not contain `overlay-accept` / `Accept overlay`.
- Unrelated dirty files in this worktree are not this effort.

## Next command to run

```bash
open http://127.0.0.1:4320/
open http://127.0.0.1:4320/overlay
```
