# Isolation vs oracle

Cleanup this test's objects by id. Do not assert the library has exactly N items.

Frozen name arrays and full-page grid Spectre couple tests to today's inventory. Prefer relative order / presence of named probes.

Drop screenshots when the DOM already asserts the action. Never Spectre "Set as baseline" for a live grid.

- **Isolation leak** — leftover objects from this or another TC. Delete by target id, then re-probe.
- **Frozen inventory/catalog** — `toEqual(['A','B',...])` or `count === N` on the whole library. Replace with named-probe presence or relative order.
- **Redundant snapshot** — chrome/panels may snapshot; the live item grid must not.
- **Real wait/auth** — timing, login, or env. Fix the wait or credential, not the oracle.
