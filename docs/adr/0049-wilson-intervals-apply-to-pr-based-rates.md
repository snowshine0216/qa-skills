# Wilson 95% intervals apply to PR-based rates

Status: Proposed (T13, 2026-10-20 UTC+8). Spec: T13 spec (qa-progress measures confirmed PRs, AI closes and RCAs).
Amends: ADR-0039 §4 (sampling unit).

The generic `wilson(k, n)` from T11-08 (z = 1.959964, exact edges, clamped to [0, 1]) is kept and applied to the T13 proportions: the human-assisted share of AI-fix PRs, the human-assisted share of new-automation PRs, and the TC fix rate (D17). The sampling unit is the confirmed merged PR. The one exception is the TC fix rate, whose unit is the TC: TCs in one PR are correlated, so that interval prints a fixed "may be too narrow" note. n is always shown, small n gives a wide interval, and 0/0 is unavailable.
**Consequences:** `wilson.mjs`, with its helpers and tests, lands on main via T11-08R from branch t11-08 (91728f877, ab66f5661, 278d96046). T11-08R keeps 91728f877 plus the 278d96046 helper guards and drops the ab66f5661 wiring: the Track A call sites, the shared-patch note and the cost cosmetics.
