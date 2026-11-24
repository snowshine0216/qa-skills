# D6 measurement results (plan M1–M4), 2026-11-24

Env `tec-l-1183620`, Tutorial project, lane slot `QA_LANE_1` (account gate passed). Bombadil v0.8.0,
`test-external` on a pre-logged-in headless Chrome (1024x768), 10-minute limit, `--instrument-javascript inline`,
`--allow-url` on the copy. Spec: the Phase 0 spec, then one selector fix round ([spec.ts](spec.ts)). Raw traces and
logs are in the main checkout's gitignored `output/qa-formal-spike/2026-11-24/m-runs/`.

| Run | Surface (copy in My Reports) | Explored | Stop | User-visible violations | Verdict |
|---|---|---|---|---|---|
| M1 | Revenue and Profit Margin by Region (prompted), `RPT_BOMBADIL_M1_20261124` | 0 clicks in 6 min | driver stalled | none (7,234 spec violations) | **tool**: the busy check matched a static `span.icon-spinner` in the prompt dialog |
| M1b | same, with the selector fix | 6 clicks | "no actions available" in 2 s | none | **tool**: Cancel on the first prompt (and on another confirm dialog) leaves `--allow-url`; the one fix round was used up, so prompted surfaces are recorded as not explorable without prompt-specific spec work |
| M2 | Subtotals with Banding, `RPT_BOMBADIL_M2_20261124` | 3,207 clicks, 15 inputs in 8.5 min | driver stalled | "An unknown error has occurred" (6 onsets) with `Invariant Violation: Expected drag drop context` | **lead**, see replay |
| M3 | Unit Sales Paged (page-by), `RPT_BOMBADIL_M3_20261124` | 3,062 clicks, 15 inputs in 7.5 min | driver stalled | same error (8 onsets) | **lead**, see replay |

Triage helper: [triage-log.mjs](triage-log.mjs). JS-level only (not user-visible): 14–15 console errors, 3–9
unhandled rejections and 3–4 uncaught exceptions per run, mostly the same react-dnd invariant.

## The recurring lead

In M2 and M3, 9 of 14 error onsets came within 1.5 s of a click on **Browse** in the report editor's **Drill Map
Editor** dialog (Edit Drill Map → Browse), about 50–120 ms after that dialog first appeared. Phase 0's lead had the
same signature (Report Limits ⊕ while the Drill Map Editor mounted).

**Replay gate: 0/3** ([replay-browse.md](replay-browse.md)): three fresh sessions at 2.5–4 s per action, six other
human-pace variants and six fast-click variants (0–35 ms apart). None reproduced. The likely missing condition is a
slow Drill Map Editor open while the editor is busy, which could not be recreated. Per the owner's decision it stays
a lead and is not sent to developers. It has now appeared in three unattended runs on three surfaces.

## Safety checks

- Boundary: every explored state stayed on the copy's URL (M1b stopped instead of leaving).
- Inventory diff of the lane's My Reports from after the copies to after all runs: no M-run copy changed. The only
  additions are the probe fixtures and the probe agent's three `RPT_BASE_PROBE_SAVEAS_*` copies.
- Password scan: no file written on this branch contains the lane password. Two raw traces contain the same
  6-character string only inside numeric fields (heap sizes, timestamps), checked with the context masked.

## Environment events

The Library server returned 503 "no healthy upstream" from about 01:35 to 01:44 UTC and restarted at 01:42:28 UTC,
then went down again from about 02:19 to 02:32 UTC. Each M run ended with "driver stalled: no event for 60s"
(01:16, 01:26, 01:35 UTC). The cause is not known from the client side: another session was also using this
environment, and no server logs were read. Whether the exploration load contributed is an open question.

## M4 decision (rule fixed in the plan before the runs)

No finding passed the 2-of-3 replay gate, so **ADR 0057 keeps the property lane parked**. Cost observed: per-surface
tuning (busy selector, prompt exits), driver stalls that cut each run to 6–8.5 minutes, and a recurring lead that
cannot be replayed. Revisit only with a way to replay Bombadil's timing (for example `shrink` support for external
browsers), or when the base model supplies properties sharper than "no error dialog".
