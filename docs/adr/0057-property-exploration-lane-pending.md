# The Bombadil property lane stays out of qa-test-run until a value measurement exists

## Status

Superseded by [ADR 0060](0060-property-exploration-lane-unparked.md), 2026-11-26: the revisit condition was met by the
2026-11-25 known-bug backtest (BCIN-10869 and BCIN-10870 replay-confirmed). Accepted, 2026-11-24 (proposed 2026-11-23). The owner chose to run the measurement now, on two or three
more Library report surfaces (plan tasks M1–M4). Evidence: [Phase 0 results](../plans/2026-11-23-formal-coverage-phase0/results.md).

## Context

Phase 0 ran Bombadil v0.8.0 against a copied Library report. The mechanics work: the boundary held, nothing
was saved or created, and the editor was explored widely. Getting there required `test-external` with a
pre-logged-in Chrome, inline-only JS instrumentation, busy-gated pacing, and a blocklist of destructive or
account-changing controls. The one user-visible error (a drag-drop context invariant when Report Limits ⊕ is
clicked while the Drill Map Editor mounts) did not survive `--reproduce` in three fresh sessions, and
`shrink` is unavailable with an external browser.

## Decision

Do not add the property lane to `qa-test-run` yet. Keep the Phase 0 spec and login helper as evidence.
Hard rules for any future use:

- Credentials never go on argv or as custom-action arguments: arguments are printed to the log and trace.
  Log in before Bombadil attaches.
- Run only on a copied fixture with a gated non-bypass account, within `--allow-url`, with destructive and
  account-changing controls blocked (save, delete, share, duplicate, add to library, favorites, export, logout).
- A violation is a lead until the existing 2-of-3 human-paced replay gate reproduces it.

## Revisit when

Unattended runs on two or three more surfaces or builds produce at least one finding that passes the replay
gate, so the cost of tuning can be compared with what it finds.

## Measurement, 2026-11-24

Three more Library report surfaces were explored ([results](../plans/2026-11-24-formal-coverage-base-model/measure/results.md)).
The prompted surface was not explorable after one fix round. The other two produced one recurring lead (a react-dnd
invariant after Browse in the Drill Map Editor), which failed the replay gate 0/3. Under this ADR's rule, the lane
stays parked.

## Consequences

No new run artifacts or `validate-run` changes. Reuse the Phase 0 spec and `cdp-login.mjs` for those measurement runs.
