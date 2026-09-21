# Isolation vs oracle

Cleanup this test's objects by id. Do not assert the library has exactly N items.

Frozen name arrays and full-page grid Spectre couple tests to today's inventory. Prefer relative order / presence of named probes.

Drop screenshots when the DOM already asserts the action. Never Spectre "Set as baseline" for a live grid.

## Reuse-first ownership

For every UI action changed by a repair, read the applicable WDIO instructions,
search similar specs by behavior, inspect their actual calls and wiring, then
read candidate owner definitions and inherited methods. Compare locator scope,
panel variant, waits, overwrite behavior, and return values.

- `reuse_existing`: call an existing owner method with equivalent semantics.
- `extend_existing`: add the smallest missing behavior to the existing owner.
- `new_surface`: create an owner only when the UI surface itself is new and the
  recorded candidates demonstrate that no existing owner fits.
- `not-applicable`: map API/data-only steps explicitly.

Capture searches, similar specs, candidates, source hashes, compatibility,
decision, owner, method, and canonical case-step references in
`context/page_object_reuse.json` (`wdio-page-object-reuse/v1`). A new test
scenario does not establish a new surface. The plan's declared page-object paths
must match `extend_existing` or `new_surface` decisions exactly.

## Fresh enforcement

The run-local `work/fix_plan.json` is the machine projection of the human
`work/fix_plan.md`. Human approval binds its permitted paths and operations,
canonical steps, the Markdown bytes, and `page_object_reuse.json` through three
digests. Recompute all three at every validation; changed bytes return to plan
review.

Require the repository hook at setup/resume. Independently run `validate` before
implementation completion, every local run, every CI trigger, and any commit or
push. Validation compares the real diff to the approved operations and invokes
the checkout-local AST checker; it never substitutes a qa-skills selector rule.

- **Isolation leak** — leftover objects from this or another TC. Delete by target id, then re-probe.
- **Frozen inventory/catalog** — `toEqual(['A','B',...])` or `count === N` on the whole library. Replace with named-probe presence or relative order.
- **Redundant snapshot** — chrome/panels may snapshot; the live item grid must not.
- **Real wait/auth** — timing, login, or env. Fix the wait or credential, not the oracle.
