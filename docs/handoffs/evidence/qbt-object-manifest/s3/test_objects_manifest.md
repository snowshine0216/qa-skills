# Test object manifest — QBT-S34

- generated_at: 2026-09-16T11:49:34.651Z
- summary: rows: 2 · reuse_inventory: 1 · create_new: 0 · unresolved: 0 · mutating: 1
- objects_sha256: 0c5a1631abb8d7495d75f7c51291f28963e7043747ed0899d65b622ea8f7b396
- inventory_reuse_sha256: 538f122dc6fe4be1d7f1009e2a122e2856c75308521036019ad44b15d37497bd
- scenarios_sha256: 6f1384d787bd5c461fa5f1d16e7e294e777c691079681c468973abdad87be354

## Warnings

(none)

## Fixture diversity

1 clones minted · 1 mutating scenarios

| Base | Mutating scenarios | Clones minted | Shared readers | Forced shared |
|---|---|---|---|---|
| RPT_A | 1 | 1 | 1 | 0 |

## Test objects

| Alias | Kind | Scope | Type | Access | Isolation | Scenarios | Current | Candidates | Decision | Note |
|---|---|---|---|---|---|---|---|---|---|---|
| RPT_A | strategy_object | selected | report | read | shared | 1 scenarios (0 mutating): scenario-01 | created · aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa · \QA\Fixtures | none | `reuse_inventory` |  |
| RPT_A__x02 | clone | selected | report | mutate | exclusive | 1 scenario (1 mutating): scenario-02 | pending · no oid · \QA\Fixtures | none | `clone_from_inventory` |  |

## How to decide

- Edit the Decision column to one of: `reuse_inventory`, `create_new`, `operator_provided`, `unresolved`, `clone_from_inventory`.
- `unresolved` blocks Stage 4.5 approval until it is changed; `--skip-confirm` does not bypass it.
- Note syntax: `oid=<32hex> folder=<path>` — required for `operator_provided`, optional override for `reuse_inventory`.
- Regenerating the manifest changes its digest and invalidates decisions made against the previous one.
