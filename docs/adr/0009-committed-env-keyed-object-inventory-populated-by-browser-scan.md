# Committed, env-keyed object inventory populated by browser scan

> **Status:** accepted 2026-06-22, amended 2026-07-20. The sections below record the **original v1
> decision as written** — including its single-file `environments/<env-id>/inventory.json` store,
> which is **no longer the current contract**. For the store layout in force today, read the
> [2026-07-20 amendment](#amendment-2026-07-20--v2-sharded-store) at the end of this document. The
> v1 text is kept verbatim as historical record.

## Original decision (2026-06-22)

The `strategy-object-inventory` skill owns a per-environment inventory of reusable testable
MicroStrategy objects (reports, dashboards, prompts, users, …) stored as a **committed, in-repo
JSON file** at repo-root `environments/<env-id>/inventory.json` (parallel to `knowledge/`), where
`env-id` is the first host label of the environment URL (e.g. `tec-l-1183620`). The skill is the
**only writer/owner**; consumers (`qa-plan-orchestrator` Phase 7, `qa-browser-test` Stage 2/3/5,
`strategy-test`) only **query** it (plus the Stage-5 best-effort `record`). The store is populated by
a **browser scan via `strategy-test`** (playwright-cli, login as `mstr1`, default surface BI Web
`mstrWeb`) — **not** by REST — and kept current by an automatic, non-fatal Stage-5 sync-back hook plus
a manual `sync-run` reconcile. Objects are matched primarily by **name + type + folder_path**
(case-insensitive merge key `(folder_path, name)`); GUIDs are best-effort. v1 only adds/updates — it
never auto-deletes.

## Why committed-in-repo (not a machine-local registry)

The target env (`tec-l-1183620.labs.microstrategy.com`) is a stable shared lab; object
GUIDs / paths / names from it are **not secret**. An in-repo, reviewable, diffable store is therefore
preferable to the machine-local secret `profiles.json` registry: it travels with the repo, is visible
in PR review, and every consumer derives the same `env-id` from its library/web URL via the shared
`lib/env-id.mjs` helper, so they all agree on which env file to read. The trade-off is that the file
is environment-specific and must be regenerated per env (no cross-env federation in v1).

## Why browser scan (not REST), despite the "no REST in browser tests" rule

`strategy-test`'s "no REST in browser tests" non-negotiable governs **test runs**. An inventory scan
is out-of-band data gathering and could legitimately use REST. We kept it on the browser path anyway
for consistency with existing tooling and the described `mstr1` login flow; the adapter is
surface-agnostic (switchable to Library). This is the surprising part of the decision and is called
out deliberately. In v1 the live browser walk is an interface stub guarded by
`STRATEGY_OBJECT_INVENTORY_BROWSER` (surfaces `BROWSER_CAPTURE_UNAVAILABLE`); the inventory fills via
`record` / `sync-run` until the walk is wired (see TODOS.md).

## Consequences

- **Matching is by name+type+folder_path, not GUID.** This aligns with the existing
  `objects_to_create.json` contract (which does not pin env-specific GUIDs) and keeps the store
  portable, but two objects sharing a folder+name collide on the merge key (the U+0000 separator keeps
  the key injective for names/paths that contain spaces). `source:"created"` rows are never clobbered
  by a scan.
- **Consumers stay decoupled and additive.** A missing or disabled inventory degrades to today's
  behavior (fresh emit / fresh creation); the Stage-5 hook is non-fatal and opt-out via
  `QA_OBJECT_INVENTORY_SYNC=0`. No consumer hard-depends on the store existing.
- **The store is reviewable but grows in git.** Each env file accumulates rows over time; v1 records
  `last_seen_at` but does not prune. An opt-in `--prune` and live-scan wiring are deferred (TODOS.md).
- **Concurrency is bounded by a same-host advisory lock** (`inventoryLock.mjs`, O_EXCL, ~30s stale
  recovery) around the read-modify-write, since `qa-browser-test` runs parallel lanes against one env
  file; a holder-pid-liveness hardening for NFS-hosted stores is a noted follow-up.

Full design and the locked decision table: `docs/2026-06-22-strategy-object-inventory/items/001-spec.md`.

## Amendment (2026-07-20) — v2 sharded store

The single-file store above is **superseded**. The inventory for an environment is now a committed
**directory** at repo-root `environments/<env-id>/inventory/`. Everything the original decision said
about *why* the store is committed in-repo, keyed by `env-id`, populated by browser scan, merged on
`(folder_path, name)`, and never auto-deleting still holds — only the on-disk shape and the access
rules change. The v1 file grew past the point where a single JSON blob was reviewable in a PR or
mergeable without whole-file conflicts; sharding by object type localizes both.

**Five categories plus metadata.** The active layout is exactly six files, no more and no fewer:
`metadata.json`, and one shard per category — `report.json`, `dashboard.json`, `document.json`,
`user.json`, and `others.json`. The first four are the object types QA reasons about by name; every
other type (prompts, personal views, filters, …) lands in `others.json`. The category set is closed,
so a read validates the directory listing exactly: a missing required file and an unexpected extra
one both throw. Dot-prefixed entries are the one carve-out — they are the recovery and staging
siblings this design itself creates, and are skipped by name. `metadata.json` holds
`schema_version`, `env`, `scan_roots`, `last_scanned_at`, `total_objects`, and a per-shard
`{ file, count, sha256 }` digest that each read verifies, so a hand-edited or half-written shard
fails loudly instead of quietly shrinking the inventory.

**Ordered envelopes preserve the aggregate order.** Sharding by type would otherwise destroy the
single order consumers already depend on for deterministic, stable query output. Each shard entry is
therefore an envelope `{ position, object }`, where `position` is the object's index in the one
aggregate list. Reassembly concatenates the shards, sorts by `position`, and requires the result to
be contiguous and unique from zero — so the round trip is exact, and any gap or duplicate is a
validation error rather than a silently reordered inventory.

**A repository boundary is the only production access.** `scripts/lib/inventoryRepository.mjs`
(`readInventory` / `updateInventory` / `initializeInventory`) is the sole production entry point.
No caller reads or writes shard files directly, and none composes its own lock. This is what makes
the remaining guarantees enforceable in one place instead of at every call site.

**Locked swap with crash recovery.** Every repository operation takes the per-environment lock and
runs recovery *before* it reads. Writes stage a complete snapshot in a sibling staging directory,
validate it, then promote by directory swap: the live directory is renamed to `.inventory-rollback`,
staging is renamed into place, the result is re-validated, and only then is the rollback removed. A
crash at any point leaves a state the next locked access resolves deterministically — a valid active
directory wins; otherwise a valid rollback is restored; an unrecoverable pair throws rather than
returning a partial inventory. On the two recoverable paths where one side is invalid, that side is
never deleted: it is renamed into a quarantine directory (`.inventory-invalid-<role>-<timestamp>-<pid>-
<uuid8>/`, `role` being `active` or `rollback`) and left on disk, preserving it for forensic inspection
of the corruption. Quarantine directories are retained indefinitely — unlike abandoned staging
directories (below), they are never reaped automatically, so evidence from a corruption incident
survives until an operator removes it by hand. Abandoned staging directories are reaped under the same
lock, and only names this repository generates are ever removed. The one deliberate exception to locking is
the read fast path: an absent environment directory means no writer has ever run, so the seed is
returned without taking the lock — which avoids creating a lock file (and the directory itself) as a
side effect of a pure read. **Browser capture stays outside the lock**; only the final merge of
captured results is locked, so a slow or hung browser walk cannot block every other consumer.

**"Absent" means ENOENT or ENOTDIR, nothing else.** The directory-existence checks behind that read
fast path and behind every `classifyDirectory` call recovery makes both stat() the path and swallow
failures — but only `ENOENT` and `ENOTDIR` (an ancestor path component isn't a directory, so the
path can never resolve to one) are genuine absence. A real fault on the same check — `EACCES`,
`EIO`, a corrupted mount — used to collapse to the same `false`/`missing` result as absence, which
on a real, populated environment silently returned the empty seed instead of the actual data,
masking it as gone. It now throws `INVENTORY_ACCESS_FAILED` naming the offending path, so a genuine
I/O fault is never indistinguishable from "no inventory yet".

**Locking every read is a real cost, accepted deliberately.** In v1 reads were lock-free; a read now
takes the same *exclusive* lock as a write, because recovery has to run before a read and recovery
mutates the directory. The consequences are not free. Concurrent readers serialize on a lock none of
them needed. A stuck writer blocks every reader for up to the 60s acquisition timeout. And the
degradation is invisible in the artifact: on `LOCK_TIMEOUT` the consumers catch and warn, so a
Stage-2 query returns `[]` reuse candidates and QA re-creates fixtures it already had — a
`console.warn`, not a failure, and nothing in the produced plan says the inventory was skipped.
Under `qa-browser-test`'s parallel lanes, N concurrent Stage-2 queries pay this serialization. We
accept it: correctness of the recover-then-read sequence is worth more than reader concurrency at
this scale, and a shared-read path would need its own lock mode plus a recovery split. Anyone
revisiting this should treat reader starvation, not write throughput, as the thing to measure.

**The lock's mutual exclusion has one accepted hole.** Each hold stamps a `randomUUID` nonce into
the lock payload and refreshes it through the held descriptor, so a holder whose lock was
stale-broken releases only its own file and never evicts its successor. That is the *eviction*
hazard, and it is closed. It is not the same as mutual exclusion: if a holder stalls past the ~30s
max age without its refresh timer firing, a waiter breaks in and both are inside their critical
sections, which can put two writers into `promoteStaging`'s multi-step directory swap. Nothing here
should be described as making a blocked holder safe. Reaching it requires the event loop to be
blocked for the full window — every critical section in this design is `fs/promises` I/O, which
yields, so the timer keeps the hold alive — and we accept that residual risk rather than add
out-of-process fencing for a same-host advisory lock. A refresh failure is not silent either: if
the periodic rewrite itself starts failing (disk full, a closed fd), the timer's catch warns via
`console.warn`, naming the lock path, rather than letting the lock go stale with zero diagnostic —
without ever throwing from the timer callback, since an unhandled rejection there would be worse.

**Metadata is derived, so it is also repairable.** Because every write rewrites all five digests and
`total_objects`, `metadata.json` conflicts in git between any two branches that both recorded — and
resolving that conflict by hand means recomputing SHA-256. The `rebuild` verb
(`scripts/lib/inventoryRebuild.mjs`, exposed as `rebuildInventory`) regenerates `metadata.json` from
the shard files under the lock, and is the one operation that skips recovery, since recovery throws
on precisely the invalid state it repairs. It validates shard entries through the same pure layout
functions, so unparseable or invariant-violating shards fail loudly, and it applies one check the
shared read path does not: every entry's `object` must be a non-null plain object carrying a string
`name`. That check exists only here because `others.json` is the catch-all category and
`categoryForObjectType(undefined)` is `'others'`, so the layout validation waves through *any* value
placed in that shard — `null`, a bare string, `{}`. Rebuild is the only path that could then stamp a
fresh, matching SHA-256 over such an entry and promote it into a store that reads back as valid
(nothing else can forge the digest by hand), after which consumers dereference `.name` on `null`. It
is deliberately **not** pushed down into `inventoryLayout.mjs`: tightening the shared read path would
re-validate every already-committed store against a rule it was not written under. So rebuild repairs
the derived file, never invents data, and never blesses data it cannot vouch for. Stray non-dot files
in the directory are quarantined, not deleted. **Dot-prefixed files placed inside `inventory/` do not
survive a rebuild**: they are the directory-listing carve-out, so they are never treated as strays and
never quarantined, but promotion swaps the whole directory and only the six canonical files are
regenerated — so anything dot-prefixed goes with the discarded rollback. That is what every other
write already does, and nothing legitimate lives inside `inventory/`: the lock, staging, rollback and
quarantine siblings this design creates all sit one level up in the environment directory. When the old
`metadata.json` cannot be parsed at all, `env`/`scan_roots`/`last_scanned_at` — which live only in
that file — reset to the seed and the operator is told to re-scan.

**Skipping recovery means rebuild owns the leftover rollback.** Promotion renames the active
directory onto `.inventory-rollback`, and POSIX `rename` fails onto a non-empty directory, so a
rollback left by an interrupted write — which recovery would have resolved before any other write —
has to be resolved by rebuild itself. The policy never discards an intact snapshot. A **valid**
leftover rollback is a complete store and is precisely the copy recovery restores, so rebuild
refuses with `INVENTORY_REBUILD_BLOCKED` rather than deleting the environment's only good data;
running any other verb recovers the state deterministically, and the operator can then rebuild if
they still want to. An **invalid** leftover rollback carries no data worth preserving in place, so
it is quarantined under the same `.inventory-invalid-rollback-*` name recovery uses — never deleted
— and the rebuild proceeds. This is what lets rebuild repair the `invalid:invalid` state that
recovery declares terminal. (`missing:invalid` is not repaired this way: with no active directory
there are no shards to read, so rebuild fails with `INVENTORY_SHARD_MISSING` regardless of the
leftover rollback's classification.)
Classification is read-only and runs before the shards are read, so a rebuild that fails on bad
shard data is still a no-op on disk.

**The v1 file is archived, audit-only.** `environments/tec-l-1183620/inventory.json` was migrated
by a one-shot migrator and moved with `git mv` to
`environments/tec-l-1183620/archive/inventory-v1-monolithic-2026-07-20.json`, byte-identical
(SHA-256 `670419e449770125a645f5ecb7e777144b31492b175848f03384d170efde9020`). It exists only so the
migration can be audited and re-verified. **No runtime code path reads it, and there is no fallback
to v1**: a missing v2 store yields the seed, never a v1 read — proven by tests asserting that a
repository containing only an archive file, or only a root `inventory.json`, still reads as the
seed. The archive is read only by the real-data regression test, and by the one-shot migrator when
explicitly pointed at it with `--source`; the migrator's *default* source remains the historical v1
location, which is what a not-yet-migrated environment would still have.
