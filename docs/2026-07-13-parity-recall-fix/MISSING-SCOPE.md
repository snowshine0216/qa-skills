# Missing scope — parity-recall-fix residual (BCIN-8337 acceptance)

**Status:** §B recall-residual follow-up **DEFERRED** by operator decision 2026-07-14. This doc records
the missing/deferred scope so a future scoped plan can resume without re-deriving it. The 5-item run is
merged to `main` (roll-up PR #332, merge commit `312198ef`).

## The number

Item 005 acceptance re-run of BCIN-8337 scored `recall.combined = **0.490**` (47/96 leaves — split
**0.208 deterministic (20/96) + 0.281 judge (27/96)**), **`untrusted`** (judge calibration agreement
0.75 < 0.90), dup **0** (PASS), size **69,717 B** (MISS, ≤ 60,667 target). Shipped honest per the G6
below-target protocol. Full record: [`ACCEPTANCE-RUN-2026-07-13.md`](ACCEPTANCE-RUN-2026-07-13.md).

**Why the number looks low:** the golden `goldens/BCIN-8337.xmind` is the **full Advanced-Sort
capability matrix (~2× the ticket's scope)**. BCIN-8337 is **Library-Report, column-axis metric sort
only**. So the bulk of the 49 residual "misses" are leaves the ticket never asked for — not drafting
failures. The 49 misses are three distinct problems; only Thread 1 is a normal fix.

## Thread 1 — lever-eligible coverage (~4–6 leaves) — the only normal fix

- `object-type` is not split into `-rows`/`-columns` per-axis dimension ids the way `metric-data-type`
  is (Item 001 precedent), so **column-axis `object-type` leaves never get drafted**: metric OP,
  derived metric, multi-form.
- This is the **one RD-1/G6-approved lever**. Lifts recall ~4–6 points — far short of the 21-point gap
  to 0.70, and **does not touch `untrusted`**.
- **Already filed** in repo-root `TODOS.md` ("object-type per-axis-id split").

## Thread 2 — scope-boundary "misses" (~40 leaves) — NOT a plan defect (operator's call)

The bulk of the residual. These are out-of-ticket-scope or already-reviewed deferrals:

- The entire **row-axis grid-structure matrix** — pre-existing regression-containment behavior, out of
  BCIN-8337's column-axis scope per the design doc's own stated scope.
- **Other-platform legs** — BI-web modern grid, iOS, Workstation.
- **Column-axis permutations** the phase-5b checkpoint review already logged as reviewed / risk-accepted
  deferrals — middle-header position, column-axis hierarchical functions, several platform legs.

Drafting these to lift recall would mean **inflating the plan with out-of-scope coverage to satisfy an
over-broad golden** (gaming the metric). **0.70 may be the wrong bar against a golden this broad.** The
decision the operator will make when §B resumes (three options, from HANDOFF §B):

- **(b) Credit a conscious scope-exclusion disposition** — mirror Item 002's spine `taxonomy_dispositions`;
  the plan declares out-of-scope leaves and they stop counting as misses. **No golden edit → respects the
  benchmark-integrity invariant.** (Presented as the cleanest fit.)
- **(a) Scope the golden per-feature** — trim/shard the xmind to the ticket scope. Most principled metric,
  but **edits a golden fixture** — direct tension with "goldens are never regenerated/edited."
- **(c) Accept recall caps ~0.50 + retarget Q1** — honest expectation reset for single-slice features;
  no mechanism change.

## Thread 3 — `untrusted` calibration (deepest blocker, biggest lift)

- No recall number is authoritative until the calibration-replay judge agrees with hand-labels **≥0.90**
  (currently **0.75**). G6 levers cannot fix this — matcher normalization cannot rebase the trust gate.
- **Highest-leverage path:** extend Item 004's deterministic pre-pass to credit **more leaf types**
  (grid-structure positions, more object types) so **fewer leaves fall to the fragile judge** — shrinking
  the judge's residual raises trust *by construction*.
- Tracked in `docs/2026-07-11-qa-plan-structural-coverage/items/001-implementation-summary.md` §6 +
  `TODOS.md` ("Recall methodology gap" — structural half resolved by items 001–005; scope + trust halves
  open).

## Resume

Pick up §B from `HANDOFF.md` "Next command". Start with Thread 1 (already in `TODOS.md`), get the operator's
Thread-2 bar decision (a/b/c above), then treat Thread 3 as the real quality lever.
