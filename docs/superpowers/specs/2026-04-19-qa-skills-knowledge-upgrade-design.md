# qa-skills Knowledge Upgrade Conflict Resolution — Design

**Status:** Draft
**Date:** 2026-04-19
**Area:** `bin/qa-skills`, `skills/strategy-knowledge/`, `.gitignore`

## Problem

`~/.qa-skills` is a git clone; `qa-skills update` runs `git pull`. The knowledge corpus under `knowledge/domain/` and `knowledge/operational/` is tracked in that repo, so any local edit (article write via `compile`, status flip from `draft` → `reviewed`, manual edit) appears as a working-tree modification. Today the update flow has a hard guard:

```bash
if [ -n "$(git status --porcelain)" ]; then
  echo "Error: uncommitted changes in working tree. Stash or commit before updating." >&2
  exit 1
fi
```

This blocks the upgrade outright. A second, noisier failure mode: `knowledge/_catalog.json` and `knowledge/_index.md` are tracked, but the `strategy-knowledge` SKILL.md and inline comments explicitly treat them as "gitignored derived artifacts" that regenerate on every `reindex`. They dirty the tree on every normal run even when the user has edited nothing.

End state: users either can't upgrade, or they `git reset --hard` and lose real edits.

## Goals

1. `qa-skills update` succeeds on a tree that has only derived-artifact churn (the common case).
2. `qa-skills update` preserves real article edits across an upgrade. On a genuine conflict (upstream and local both edited the same article), git surfaces the conflict; nothing is silently overwritten.
3. Consumers of `retrieve` get correct results regardless of whether anyone ran `reindex` manually — the catalog is treated as derived.
4. No change to the "shared corpus, anyone can edit any piece, edits flow back via commits" model.

## Non-goals

- Restructuring the knowledge directory into shipped/user namespaces.
- Introducing a branching or overlay workflow for edits.
- Auto-merging conflicting article content (we surface the conflict, not resolve it).

## Design

Four layered changes, each independent:

### 1. Gitignore derived artifacts and untrack them

`_catalog.json` and `_index.md` are rebuilt from articles on every `reindex`. They have no business being tracked.

- Add to `.gitignore`:
  ```
  knowledge/_catalog.json
  knowledge/_index.md
  ```
- One-time: `git rm --cached knowledge/_catalog.json knowledge/_index.md` committed alongside the gitignore entry.

Migration for existing installs: when users run `qa-skills update` after this lands, `git pull` removes the tracked copies. The new stash-based update flow (section 2) absorbs whatever the user had locally and replays it on top; because the files are now gitignored, the replayed content lands as untracked working-tree files, which is fine. If lazy rebuild (section 3) triggers, they get overwritten with a correct regeneration anyway.

### 2. Stash → pull → pop in `qa-skills update`

Replace the `_update()` function in `bin/qa-skills` (currently [bin/qa-skills:446-485](bin/qa-skills:446)):

```
1. Capture pre-pull HEAD and version.
2. If working tree is dirty:
     git stash push --include-untracked --message "qa-skills-upgrade-autostash-$(date +%s)"
     STASHED=1
3. git pull --ff-only
   On "not possible to fast-forward" (divergence from local commits):
     If STASHED: git stash pop
     Print: "Your local ~/.qa-skills has unpushed commits. Upgrade requires a
       rebase. Run: git -C ~/.qa-skills pull --rebase, then re-run qa-skills update."
     Exit 1.
   On any other failure (network, auth):
     If STASHED: git stash pop
     Print: "Pull failed: <git stderr>. Working tree restored. Try again later."
     Exit 1.
4. If STASHED:
     git stash pop
     On stash-pop conflict:
       Leave conflict markers in place.
       Print: "Article conflict during upgrade. Resolve manually:
         - Edit the files shown above.
         - Run: git -C ~/.qa-skills add <file> && git -C ~/.qa-skills stash drop
       Or abort: git -C ~/.qa-skills checkout -- <file> && git -C ~/.qa-skills stash drop"
       Exit 0 with warning status, not error — the pull itself succeeded.
5. Run setup (unchanged).
6. Run reindex (section 4).
```

Conflict-resolution policy is manual by default — match the user's "everyone can edit any piece" model where a simultaneous-edit conflict is a real content disagreement. `-X ours` and `-X theirs` remain available via raw `git` for power users; we don't expose them as flags on `qa-skills update` (YAGNI).

The `--ff-only` choice is deliberate: it covers the dominant "edit without committing" case safely, and for the less common "I committed locally" case we give a clear one-line next step instead of silently rewriting history via rebase.

### 3. Lazy auto-rebuild in `retrieve`

Promote the existing staleness check in [skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs:62-73](skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs:62) from "warn and proceed" to "rebuild, then proceed."

Flow change inside `retrieve`:

```
if !exists(_catalog.json):
  buildCatalog() → write to _catalog.json (atomic rename, same as cmd-reindex)
  render index → write to _index.md
  fall through to normal search
else:
  current = read(_catalog.json)
  fresh = buildCatalog()
  if fresh.content_hash != current.content_hash:
    write(fresh) atomically
    replace `current` with `fresh`
  continue with `current`
```

Extract the write-catalog-and-index logic into a shared helper (e.g. `writeCatalogAndIndex(knowledgeDir, catalog)`) so `cmd-reindex.mjs` and the lazy rebuild call the same code.

Retain the existing `[catalog:stale-check-failed]` warning for unreadable directories.

### 4. Hook `reindex` into `qa-skills update`

After `git pull` (and any stash pop) completes successfully in `_update()`, run:

```
bash "$SCRIPT_DIR/skills/strategy-knowledge/scripts/run.sh" reindex
```

This keeps the first post-upgrade `retrieve` cheap (no lazy rebuild needed) and lets the update log confirm "Indexed N articles" so users see knowledge is healthy.

Non-fatal: if reindex fails (e.g., malformed article after a bad merge), print a warning and continue. The user's next `retrieve` will hit the lazy path and surface the same error with context.

## File changes

| File | Change |
|------|--------|
| `.gitignore` | Add `knowledge/_catalog.json`, `knowledge/_index.md` |
| Repo tree | `git rm --cached` of the two derived files |
| `bin/qa-skills` | Rewrite `_update()` with stash/pull/pop; add post-pull `reindex` call |
| `skills/strategy-knowledge/scripts/lib/cmd-reindex.mjs` | Extract write logic into helper; keep CLI behavior identical |
| `skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs` | Replace stale-warning path with lazy rebuild using the shared helper |
| `skills/strategy-knowledge/scripts/lib/catalogWriter.mjs` *(new)* | `writeCatalogAndIndex(dir, catalog)` atomic-write helper |
| `skills/strategy-knowledge/CHANGELOG.md` | Note the behavior change |
| `bin/qa-skills.test.mjs` | Add `_update()` tests (see Testing) |
| `skills/strategy-knowledge/scripts/test/wikiRetrieval.lazyRebuild.test.mjs` *(new)* | Lazy rebuild tests |
| `tests/qa-skills-upgrade-flow.sh` *(new)* | Bash integration test for stash/pull/pop |

## Testing plan

**Unit — wikiRetrieval lazy rebuild** (`skills/strategy-knowledge/scripts/test/wikiRetrieval.lazyRebuild.test.mjs`)
- Missing catalog → rebuild writes `_catalog.json` + `_index.md`; retrieve returns results from new articles.
- Stale catalog (content_hash diff) → rebuild replaces file; retrieve reflects latest content.
- Catalog build fails (e.g., permission denied on write) → retrieve returns warnings, does not throw.
- Concurrent retrieves → atomic rename prevents partial-file reads.

**Unit — `_update()` shell logic** (`bin/qa-skills.test.mjs`)
- Clean tree → behaves as today.
- Dirty tree, no conflicts upstream → stash/pull/pop succeeds, working tree matches pre-upgrade edits on top of new HEAD.
- Dirty tree, same-file conflict upstream → stash pop leaves markers; script exits with warning (not error), message references the conflicted path and resolution commands.
- Pull fails (network) → working tree restored to pre-upgrade state via reset + stash pop.

**Integration — end-to-end** (`tests/qa-skills-upgrade-flow.sh`)
- Set up a fake upstream repo + local clone, seed shared articles, simulate each scenario from the unit list with real `git` operations.

**Migration test**
- Repo snapshot with `_catalog.json` and `_index.md` tracked + modified locally → run upgrade → verify files end up untracked, gitignored, and regenerated.

## Risks and edge cases

- **Stash pop restores a now-gitignored file as untracked tracked content.** Verified OK: `git stash pop` replays the diff; once applied, the file is present in the working tree, and `git status` treats it per `.gitignore` rules (ignored).
- **User has never run setup, so `~/.qa-skills` has no `.env`.** Unchanged — `_update()` already calls setup at the end.
- **Concurrent `retrieve` calls racing on lazy rebuild.** Atomic rename (already used by `cmd-reindex.mjs`) makes this safe: readers either see old or new, never partial.
- **Very large corpora (hundreds of articles).** Catalog build reads file headers only; sub-second on realistic sizes. If this becomes a problem, add an mtime-based fast path.
- **Stash pop success but reindex fails afterward.** Print warning with the error, leave working tree intact, exit 0. Lazy rebuild will surface the same problem when consumers retrieve.

## Open questions

None blocking. The conflict-resolution policy (manual) is the only design choice with a path-not-taken; it's documented above.

## Rollout

Single PR: gitignore + untrack + `_update()` rewrite + lazy rebuild + tests. No feature flag needed — the new behavior is strictly more permissive than the old one for the clean-tree case and strictly better for the dirty-tree case.
