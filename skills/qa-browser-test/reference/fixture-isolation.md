# Fixture isolation

Plan-level declaration that controls whether a mutating scenario may share its bound fixture with other scenarios. It is **not** a QPO `Requires fixture capabilities:` token.

## Declaration

A leading declaration on a scenario, in any order with Applies to / Iterates / Requires / Risk refs:

```
Fixture isolation: exclusive
Fixture isolation: shared
```

- `exclusive` (or omit the line when the scenario mutates): Stage 2.7 mints a clone owned by that `(scenario, surface)` pair and rewrites the scenario's fixture bindings onto the clone alias.
- `shared`: the scenario keeps the base fixture even if its steps mutate. More than three forced-shared mutators on one base still raise `SHARED_MUTABLE_FIXTURE`.
- Declaring both `exclusive` and `shared` on one scenario fails closed at parse (`FIXTURE_ISOLATION_CONFLICT`).

Authoring and consumption units of the same scenario share one clone.

## Clone alias

`${base}__xNN` where `NN` is the scenario id's digits (`scenario-36` → `RPT_NormalObjectPrompt__x36`). A surface slug is appended only when the same scenario binds the same base on more than one surface: `${base}__xNN-${surfaceSlug}`. Alias charset `[A-Za-z0-9_-]`. The clone's physical title equals the alias exactly.

## Clone decisions

Clone rows default to `clone_from_inventory` when the base row's default is `reuse_inventory` or `operator_provided`, else `create_new`. Valid clone tokens: `clone_from_inventory` | `create_new` | `operator_provided` | `unresolved`. `reuse_inventory` on a clone is invalid. `clone_from_inventory` on a base is invalid.

## `depends_on` and Save As

Each clone entry has `depends_on: [<base>]`, so Stage 5 creates the base first. Clones are provisioned by File → Save As from the base's resolved object id (or exact name in `folder_path` when the oid is not yet a 32-hex) into the base's folder, titled exactly the clone alias, then live-verified for title + oid. The verified oid lands on the clone entry.
