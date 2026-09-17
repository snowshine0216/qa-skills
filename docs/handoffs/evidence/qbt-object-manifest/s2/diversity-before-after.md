# Fixture diversity — S1 before vs S2 after exclusive clones

Compare S1 operator evidence `docs/handoffs/evidence/qbt-object-manifest/s1/test_objects_manifest.md` with S2.3 evidence `docs/handoffs/evidence/qbt-object-manifest/s2/test_objects_manifest.md`. Freeze `fixture_groups` counts come from `buildManifest` over the bcin9446 aggregate before rewrite vs `docs/handoffs/evidence/qbt-object-manifest/s2/freeze-after-clones.json`.

## Counts

| Metric | Before (S1) | After (S2.3 / clone freeze) |
|---|---|---|
| Manifest rows | 26 | 59 |
| `SHARED_MUTABLE_FIXTURE` warnings | 2 | 0 |
| Clones minted | 0 | 33 |
| Mutating scenarios on shared `RPT_NormalObjectPrompt` | 22 | 0 (base is read/shared; 20 reader scenarios remain) |
| Freeze `fixture_groups` | 2 (`null`, `RPT_NormalObjectPrompt`) | 5 (`null`, `__x36`, `__x37`, `__x38`, `__x40`) |

## Before (S1)

26 rows. Mutating isolation is `shared`. Two warnings, including 22 mutating scenarios on one alias:

```
- `SHARED_MUTABLE_FIXTURE` RPT_NormalObjectPrompt: 22 distinct scenarios mutate this shared fixture
```

The other warning is `RPT_TemplatePrompt` (4 mutating scenarios). The `RPT_NormalObjectPrompt` row is `mutate` / `shared` / 42 scenarios (22 mutating).

## After (S2.3)

59 rows. 0 warnings. 33 clones for 33 mutating scenarios. Clone rows such as `RPT_NormalObjectPrompt__x36` have kind `clone`, isolation `exclusive`, and decision `clone_from_inventory`. The base `RPT_NormalObjectPrompt` is now `read` / `shared` with 20 reader scenarios (0 mutating).

Warnings block after clones:

```
## Warnings

(none)
```

Quoted Fixture diversity table from the S2.3 evidence manifest:

```
## Fixture diversity

33 clones minted · 33 mutating scenarios

| Base | Mutating scenarios | Clones minted | Shared readers | Forced shared |
|---|---|---|---|---|
| RPT_FlatGrid | 2 | 2 | 6 | 0 |
| RPT_NormalObjectPrompt | 22 | 22 | 20 | 0 |
| RPT_NotInUserLibrary | 1 | 1 | 0 | 0 |
| RPT_SqlView | 3 | 3 | 0 | 0 |
| RPT_Static | 1 | 1 | 1 | 0 |
| RPT_TemplatePrompt | 4 | 4 | 1 | 0 |
```
