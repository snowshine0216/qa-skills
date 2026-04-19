# qa-skills Knowledge Upgrade Conflict Resolution — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix `qa-skills update` so it succeeds when the knowledge tree has local modifications, and treats `_catalog.json`/`_index.md` as derived artifacts that regenerate on demand.

**Architecture:** Four layered changes — (1) gitignore derived artifacts, (2) stash→pull→pop in the update flow with explicit handling for FF-rejection, pull failure, and stash-pop conflicts, (3) lazy catalog rebuild inside `retrieve` keyed on the existing content_hash check, (4) explicit `reindex` after a successful pull so the first post-upgrade retrieve is cheap.

**Tech Stack:** bash 5+ (`bin/qa-skills`), Node.js ESM (`skills/strategy-knowledge/scripts/lib/*.mjs`), vitest for JS tests, bash+`set -uo pipefail` for shell integration tests.

**Spec:** [docs/superpowers/specs/2026-04-19-qa-skills-knowledge-upgrade-design.md](docs/superpowers/specs/2026-04-19-qa-skills-knowledge-upgrade-design.md)

---

## File Structure

**Created:**
- `skills/strategy-knowledge/scripts/lib/catalogWriter.mjs` — atomic write helper for `_catalog.json` + `_index.md`
- `skills/strategy-knowledge/scripts/test/catalogWriter.test.mjs` — unit tests for the helper
- `skills/strategy-knowledge/scripts/test/wikiRetrieval.lazyRebuild.test.mjs` — tests for lazy rebuild behavior
- `tests/qa-skills-upgrade-flow.sh` — end-to-end bash test for the update flow

**Modified:**
- `.gitignore` — add `knowledge/_catalog.json`, `knowledge/_index.md`
- `skills/strategy-knowledge/scripts/lib/cmd-reindex.mjs` — delegate write logic to `catalogWriter`
- `skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs` — replace warn-on-stale with rebuild-on-stale
- `bin/qa-skills` (`_update()`) — replace hard-abort guard with stash/pull/pop, add post-pull reindex
- `bin/qa-skills.test.mjs` — add `qa-skills update` tests
- `skills/strategy-knowledge/CHANGELOG.md` — record the behavior change

**Untracked (one-time):**
- `knowledge/_catalog.json` — `git rm --cached`
- `knowledge/_index.md` — `git rm --cached`

---

## Task 1: Extract `catalogWriter` with failing test

**Files:**
- Create: `skills/strategy-knowledge/scripts/test/catalogWriter.test.mjs`
- Create: `skills/strategy-knowledge/scripts/lib/catalogWriter.mjs`

- [ ] **Step 1: Write the failing test**

Create `skills/strategy-knowledge/scripts/test/catalogWriter.test.mjs`:

```javascript
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { writeCatalogAndIndex } from '../lib/catalogWriter.mjs'

describe('writeCatalogAndIndex', () => {
  let dir
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'catalog-writer-'))
    mkdirSync(join(dir, 'domain'), { recursive: true })
    mkdirSync(join(dir, 'operational'), { recursive: true })
  })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  it('writes _catalog.json and _index.md atomically from a catalog object', () => {
    const catalog = { content_hash: 'abc', entries: [] }
    writeCatalogAndIndex(dir, catalog)
    expect(existsSync(join(dir, '_catalog.json'))).toBe(true)
    expect(existsSync(join(dir, '_index.md'))).toBe(true)
    const parsed = JSON.parse(readFileSync(join(dir, '_catalog.json'), 'utf-8'))
    expect(parsed.content_hash).toBe('abc')
  })

  it('leaves no .tmp files behind after a successful write', () => {
    writeCatalogAndIndex(dir, { content_hash: 'xyz', entries: [] })
    expect(existsSync(join(dir, '_catalog.json.tmp'))).toBe(false)
    expect(existsSync(join(dir, '_index.md.tmp'))).toBe(false)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/catalogWriter.test.mjs`
Expected: FAIL — "Cannot find module '../lib/catalogWriter.mjs'"

- [ ] **Step 3: Write minimal implementation**

Create `skills/strategy-knowledge/scripts/lib/catalogWriter.mjs`:

```javascript
// I/O module: atomic writer for _catalog.json and _index.md.
// Used by cmd-reindex and the lazy rebuild inside wikiRetrieval.

import { writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { renderIndex } from './indexRenderer.mjs'

/**
 * Write catalog and index atomically to knowledgeDir.
 *
 * @param {string} knowledgeDir
 * @param {object} catalog - shape: { content_hash, entries, ... }
 * @throws if writes cannot complete
 */
export function writeCatalogAndIndex(knowledgeDir, catalog) {
  const catalogPath = join(knowledgeDir, '_catalog.json')
  const tmpCatalog = catalogPath + '.tmp'
  writeFileSync(tmpCatalog, JSON.stringify(catalog, null, 2) + '\n')
  renameSync(tmpCatalog, catalogPath)

  const indexPath = join(knowledgeDir, '_index.md')
  const tmpIndex = indexPath + '.tmp'
  writeFileSync(tmpIndex, renderIndex(catalog))
  renameSync(tmpIndex, indexPath)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/catalogWriter.test.mjs`
Expected: PASS (2 tests)

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/catalogWriter.mjs \
        skills/strategy-knowledge/scripts/test/catalogWriter.test.mjs
git commit -m "feat(strategy-knowledge): extract writeCatalogAndIndex helper"
```

---

## Task 2: Point `cmd-reindex.mjs` at the new helper

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/cmd-reindex.mjs`

- [ ] **Step 1: Verify existing reindex tests still target CLI behavior**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/ -t reindex`
Expected: existing tests PASS against current implementation.

- [ ] **Step 2: Replace inline write logic with the helper**

Edit `skills/strategy-knowledge/scripts/lib/cmd-reindex.mjs` — replace the body (lines 5-40 in the current file) with:

```javascript
#!/usr/bin/env node
// CLI command: reindex
// Rebuilds _catalog.json and _index.md from articles in knowledge/domain/ and knowledge/operational/.

import { buildCatalog } from './catalogBuilder.mjs'
import { writeCatalogAndIndex } from './catalogWriter.mjs'

const knowledgeDir = process.argv[2]

if (!knowledgeDir || process.argv.includes('--help')) {
  console.log('Usage: cmd-reindex.mjs <knowledge-dir>')
  process.exit(process.argv.includes('--help') ? 0 : 1)
}

const { catalog, warnings } = await buildCatalog(knowledgeDir)

try {
  writeCatalogAndIndex(knowledgeDir, catalog)
} catch (err) {
  console.error(`Error writing catalog: ${err.message}`)
  process.exit(1)
}

const domainCount = catalog.entries.filter(e => e.type === 'domain').length
const opCount = catalog.entries.filter(e => e.type === 'operational').length
const total = catalog.entries.length

console.log(`Indexed ${total} articles (${domainCount} domain, ${opCount} operational).${warnings.length > 0 ? ` ${warnings.length} warnings.` : ''}`)

for (const w of warnings) {
  console.warn(`  Warning: ${w}`)
}
```

- [ ] **Step 3: Run full strategy-knowledge test suite**

Run: `npx vitest run skills/strategy-knowledge/`
Expected: PASS across all tests (no behavior change, just delegation).

- [ ] **Step 4: Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/cmd-reindex.mjs
git commit -m "refactor(strategy-knowledge): cmd-reindex delegates to catalogWriter"
```

---

## Task 3: Lazy rebuild — missing catalog

**Files:**
- Create/edit: `skills/strategy-knowledge/scripts/test/wikiRetrieval.lazyRebuild.test.mjs`
- Modify: `skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs`

- [ ] **Step 1: Write failing test for missing-catalog rebuild**

Create `skills/strategy-knowledge/scripts/test/wikiRetrieval.lazyRebuild.test.mjs`:

```javascript
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { retrieve } from '../lib/wikiRetrieval.mjs'

function seedArticle(dir, type, slug, status = 'reviewed') {
  const body = `---
title: ${slug}
type: ${type}
tags: [${slug}]
source: "test/${slug}"
status: ${status}
created_at: "2026-04-19T00:00:00Z"
updated_at: "2026-04-19T00:00:00Z"
---

# ${slug}

Content about ${slug}.
`
  writeFileSync(join(dir, type, `${slug}.md`), body)
}

describe('wikiRetrieval lazy rebuild', () => {
  let dir
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'wiki-lazy-'))
    mkdirSync(join(dir, 'domain'), { recursive: true })
    mkdirSync(join(dir, 'operational'), { recursive: true })
    seedArticle(dir, 'domain', 'login-flow')
  })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  it('rebuilds catalog on missing file and returns real results', async () => {
    expect(existsSync(join(dir, '_catalog.json'))).toBe(false)
    const result = await retrieve(dir, 'login')
    expect(existsSync(join(dir, '_catalog.json'))).toBe(true)
    expect(existsSync(join(dir, '_index.md'))).toBe(true)
    expect(result.articles.length).toBe(1)
    expect(result.articles[0].slug).toBe('login-flow')
    expect(result.warnings).not.toContain(expect.stringContaining('[catalog:missing]'))
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/wikiRetrieval.lazyRebuild.test.mjs -t "missing file"`
Expected: FAIL — returns empty articles with `[catalog:missing]` warning (current behavior).

- [ ] **Step 3: Implement the missing-catalog rebuild path**

Open `skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs`. At the top, add the import:

```javascript
import { writeCatalogAndIndex } from './catalogWriter.mjs'
```

Replace the `if (!existsSync(catalogPath))` block (currently lines 40-48) with:

```javascript
  if (!existsSync(catalogPath)) {
    // Lazy rebuild: catalog missing (fresh install or gitignored).
    try {
      const { catalog: fresh } = await buildCatalog(knowledgeDir)
      writeCatalogAndIndex(knowledgeDir, fresh)
    } catch (err) {
      return {
        articles: [],
        warnings: [`[catalog:rebuild-failed] Could not build catalog: ${err.message}`],
        stale: false,
      }
    }
  }
```

- [ ] **Step 4: Run the new test and existing wikiRetrieval tests**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/wikiRetrieval`
Expected: PASS including new missing-catalog test.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs \
        skills/strategy-knowledge/scripts/test/wikiRetrieval.lazyRebuild.test.mjs
git commit -m "feat(strategy-knowledge): lazy rebuild catalog when missing"
```

---

## Task 4: Lazy rebuild — stale catalog

**Files:**
- Modify: `skills/strategy-knowledge/scripts/test/wikiRetrieval.lazyRebuild.test.mjs`
- Modify: `skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs`

- [ ] **Step 1: Add failing test for stale-catalog rebuild**

Append to `wikiRetrieval.lazyRebuild.test.mjs` (inside the same `describe` block):

```javascript
  it('rebuilds catalog when content_hash drifts, returns updated results', async () => {
    // Prime catalog from initial state
    await retrieve(dir, 'login')
    // Add a new article, simulating a user edit after catalog was written
    seedArticle(dir, 'operational', 'session-timeout')
    const result = await retrieve(dir, 'session')
    expect(result.articles.length).toBe(1)
    expect(result.articles[0].slug).toBe('session-timeout')
    // Warning string should not claim stale — rebuild made it fresh
    const staleWarning = result.warnings.find(w => w.startsWith('[catalog:stale]'))
    expect(staleWarning).toBeUndefined()
  })
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/wikiRetrieval.lazyRebuild.test.mjs -t "content_hash drifts"`
Expected: FAIL — `session-timeout` article not found because catalog is stale.

- [ ] **Step 3: Replace the stale-warning path with rebuild**

In `skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs`, replace the current stale-detection block (the `let stale = false` through the `catch` that emits `[catalog:stale-check-failed]`, currently ~lines 62-73) with:

```javascript
  // Staleness check: rebuild catalog and compare content_hash; on drift,
  // replace on disk and use fresh catalog for this query.
  let stale = false
  const warnings = []
  try {
    const { catalog: fresh } = await buildCatalog(knowledgeDir)
    if (fresh.content_hash !== catalog.content_hash) {
      try {
        writeCatalogAndIndex(knowledgeDir, fresh)
        catalog = fresh
      } catch (err) {
        stale = true
        warnings.push(`[catalog:stale] Catalog outdated and rewrite failed: ${err.message}`)
      }
    }
  } catch (err) {
    warnings.push(`[catalog:stale-check-failed] Could not verify freshness: ${err.message}`)
  }
```

Note: `catalog` must be declared with `let`, not `const`, a few lines above where it's parsed from the file. Change:
```javascript
  let catalog
  try {
    catalog = JSON.parse(readFileSync(catalogPath, 'utf-8'))
```
Confirm it's already `let` — if it's `const`, change it to `let`.

- [ ] **Step 4: Run the full wikiRetrieval test suite**

Run: `npx vitest run skills/strategy-knowledge/scripts/test/wikiRetrieval`
Expected: PASS on both lazy rebuild tests and existing tests.

- [ ] **Step 5: Commit**

```bash
git add skills/strategy-knowledge/scripts/lib/wikiRetrieval.mjs \
        skills/strategy-knowledge/scripts/test/wikiRetrieval.lazyRebuild.test.mjs
git commit -m "feat(strategy-knowledge): rebuild stale catalog on retrieve"
```

---

## Task 5: Gitignore derived artifacts and untrack them

**Files:**
- Modify: `.gitignore`
- Untrack: `knowledge/_catalog.json`, `knowledge/_index.md`

- [ ] **Step 1: Update `.gitignore`**

Edit `.gitignore` — add these lines near the existing `knowledge/_retrieval.log.jsonl` entry (around line 25):

```
# Derived artifacts — regenerated by reindex / lazy rebuild
knowledge/_catalog.json
knowledge/_index.md
```

- [ ] **Step 2: Untrack the current committed copies**

```bash
git rm --cached knowledge/_catalog.json knowledge/_index.md
```

Expected: prints "rm 'knowledge/_catalog.json'" and "rm 'knowledge/_index.md'".

- [ ] **Step 3: Verify working tree**

```bash
git status
```
Expected: `.gitignore` modified; `knowledge/_catalog.json` and `knowledge/_index.md` staged for deletion (from index only — files still on disk and gitignored).

- [ ] **Step 4: Run strategy-knowledge tests**

Run: `npx vitest run skills/strategy-knowledge/`
Expected: PASS. Lazy rebuild regenerates the two files when needed.

- [ ] **Step 5: Commit**

```bash
git add .gitignore knowledge/_catalog.json knowledge/_index.md
git commit -m "chore(knowledge): gitignore derived catalog and index files"
```

---

## Task 6: `_update()` — test scaffold and clean-tree happy path

**Files:**
- Modify: `bin/qa-skills.test.mjs`
- Modify: `bin/qa-skills`

- [ ] **Step 1: Write failing test for clean-tree update**

Append to `bin/qa-skills.test.mjs` a new `describe` block at the end:

```javascript
describe('qa-skills update', () => {
  let upstream, home

  beforeEach(() => {
    upstream = mkdtempSync(join(tmpdir(), 'qa-skills-upstream-'))
    home = mkdtempSync(join(tmpdir(), 'qa-skills-home-'))
    // Build a minimal bare-like upstream with a VERSION file and knowledge dir
    spawnSync('git', ['-C', upstream, 'init', '-q', '-b', 'main'], { encoding: 'utf8' })
    writeFileSync(join(upstream, 'VERSION'), '0.1.0\n')
    mkdirSync(join(upstream, 'knowledge', 'domain'), { recursive: true })
    writeFileSync(join(upstream, 'knowledge', 'domain', 'seed.md'), `---
title: Seed
type: domain
tags: [seed]
source: "upstream/seed"
status: reviewed
created_at: "2026-04-19T00:00:00Z"
updated_at: "2026-04-19T00:00:00Z"
---

# Seed
Upstream content.
`)
    writeFileSync(join(upstream, 'setup'), '#!/usr/bin/env bash\nexit 0\n')
    spawnSync('chmod', ['+x', join(upstream, 'setup')])
    spawnSync('git', ['-C', upstream, 'add', '-A'], { encoding: 'utf8' })
    spawnSync('git', ['-C', upstream, 'commit', '-q', '-m', 'seed'], {
      encoding: 'utf8',
      env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' },
    })
    // Clone upstream into home
    spawnSync('git', ['clone', '-q', upstream, home], { encoding: 'utf8' })
  })

  afterEach(() => {
    rmSync(upstream, { recursive: true, force: true })
    rmSync(home, { recursive: true, force: true })
  })

  function runUpdate(env = {}) {
    return spawnSync('bash', [SCRIPT, 'update'], {
      cwd: home,
      encoding: 'utf8',
      env: { ...process.env, CI: 'true', ...env },
    })
  }

  it('clean tree, no upstream changes: prints "Already up to date"', () => {
    // Re-point SCRIPT to the home clone's bin/qa-skills so SCRIPT_DIR resolves to home
    const result = spawnSync('bash', [join(home, 'bin', 'qa-skills') ], {
      cwd: home,
      encoding: 'utf8',
      env: { ...process.env, CI: 'true' },
      input: '',
    })
    // If the home clone lacks bin/qa-skills (minimal seed above), copy it in
    // NOTE: this test presumes the repo under test is the one calling the test runner.
    // Use the existing SCRIPT with SCRIPT_DIR pointed at home via wrapper:
    const wrapper = join(home, 'run-update.sh')
    writeFileSync(wrapper, `#!/usr/bin/env bash\ncd "${home}"\nbash "${SCRIPT}" update\n`)
    spawnSync('chmod', ['+x', wrapper])
    const r = spawnSync('bash', [wrapper], { encoding: 'utf8', env: { ...process.env, CI: 'true' } })
    expect(r.stdout + r.stderr).toMatch(/Already up to date|Pulling latest changes/)
    expect(r.status).toBe(0)
  })
})
```

**Important**: `_update()` uses `SCRIPT_DIR` derived from the `qa-skills` bin path. The shell test must call the script with the home directory as CWD so git commands target the clone. The wrapper approach above works for this.

- [ ] **Step 2: Run test to verify it fails or flakes**

Run: `npx vitest run bin/qa-skills.test.mjs -t "qa-skills update"`
Expected: may FAIL today because `_update()` does `git -C "$script_dir"` where `script_dir` is the source repo, not the clone. This mismatch is what we'll confirm before changing logic.

- [ ] **Step 3: No implementation change yet — this task only confirms the test harness works against current behavior**

If the test fails because of the SCRIPT_DIR mismatch, refactor the test to run the clone's own `bin/qa-skills` (copy bin/ into the home clone during setup). Update the `beforeEach`:

```javascript
    // Copy bin/ into home clone so SCRIPT_DIR resolves correctly
    mkdirSync(join(home, 'bin'), { recursive: true })
    const realBin = resolve(__dirname, 'qa-skills')
    writeFileSync(join(home, 'bin', 'qa-skills'), readFileSync(realBin, 'utf-8'))
    spawnSync('chmod', ['+x', join(home, 'bin', 'qa-skills')])
```

(`readFileSync` must be imported at the top of the test file.)

Update the test to invoke `join(home, 'bin', 'qa-skills')` instead of a wrapper.

Run again: `npx vitest run bin/qa-skills.test.mjs -t "Already up to date"`
Expected: PASS (no change to production code yet).

- [ ] **Step 4: Commit the test scaffold**

```bash
git add bin/qa-skills.test.mjs
git commit -m "test(qa-skills): add update-flow harness with isolated clone"
```

---

## Task 7: `_update()` — stash/pull/pop for dirty tree without conflict

**Files:**
- Modify: `bin/qa-skills.test.mjs`
- Modify: `bin/qa-skills`

- [ ] **Step 1: Write failing test for dirty-tree upgrade**

Add inside the `describe('qa-skills update', …)` block:

```javascript
  it('dirty tree, upstream advances unrelated file: edits preserved, pull succeeds', () => {
    const bin = join(home, 'bin', 'qa-skills')
    // Simulate upstream adding a new article
    writeFileSync(join(upstream, 'knowledge', 'domain', 'new-upstream.md'), `---
title: New Upstream
type: domain
tags: [new]
source: "upstream/new"
status: reviewed
created_at: "2026-04-19T00:00:00Z"
updated_at: "2026-04-19T00:00:00Z"
---

# New Upstream
`)
    spawnSync('git', ['-C', upstream, 'add', '-A'], { encoding: 'utf8' })
    spawnSync('git', ['-C', upstream, 'commit', '-q', '-m', 'add new'], {
      encoding: 'utf8',
      env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' },
    })
    // User locally edits the seed article
    writeFileSync(join(home, 'knowledge', 'domain', 'seed.md'),
      readFileSync(join(home, 'knowledge', 'domain', 'seed.md'), 'utf-8') + '\nLocal edit.\n')

    const r = spawnSync('bash', [bin, 'update'], {
      cwd: home,
      encoding: 'utf8',
      env: { ...process.env, CI: 'true' },
    })
    expect(r.status).toBe(0)
    // User's edit is preserved
    expect(readFileSync(join(home, 'knowledge', 'domain', 'seed.md'), 'utf-8')).toContain('Local edit.')
    // Upstream's new article was pulled in
    expect(existsSync(join(home, 'knowledge', 'domain', 'new-upstream.md'))).toBe(true)
  })
```

- [ ] **Step 2: Run test to verify it fails against current logic**

Run: `npx vitest run bin/qa-skills.test.mjs -t "dirty tree, upstream advances"`
Expected: FAIL — `_update()` aborts with "Error: uncommitted changes in working tree."

- [ ] **Step 3: Rewrite `_update()` in `bin/qa-skills`**

Replace the current `_update()` function (lines ~446-485) with:

```bash
_update() {
  local script_dir="$SCRIPT_DIR"
  local stash_msg="qa-skills-upgrade-autostash-$(date +%s)"
  local stashed=0

  local pre_pull
  pre_pull="$(git -C "$script_dir" rev-parse HEAD 2>/dev/null || echo "unknown")"
  local before_version
  before_version="$(cat "$VERSION_FILE" 2>/dev/null || echo "unknown")"

  # Stash any local changes (tracked modifications + untracked files)
  if [ -n "$(git -C "$script_dir" status --porcelain 2>/dev/null)" ]; then
    if ! git -C "$script_dir" stash push --include-untracked --message "$stash_msg" >/dev/null; then
      echo "Error: could not stash local changes. Resolve manually and re-run." >&2
      exit 1
    fi
    stashed=1
  fi

  echo "Pulling latest changes..."
  if ! git -C "$script_dir" pull --ff-only 2>/tmp/qa-skills-pull-err; then
    local pull_err
    pull_err="$(cat /tmp/qa-skills-pull-err 2>/dev/null || true)"
    rm -f /tmp/qa-skills-pull-err
    if echo "$pull_err" | grep -qiE 'not possible to fast-forward|diverging'; then
      echo "Error: your local $script_dir has commits not on the remote."
      echo "Upgrade requires a rebase. Run:"
      echo "  git -C $script_dir pull --rebase"
      echo "Then re-run: qa-skills update"
    else
      echo "Error: pull failed — $pull_err" >&2
    fi
    if [ "$stashed" -eq 1 ]; then
      git -C "$script_dir" stash pop >/dev/null 2>&1 || true
    fi
    exit 1
  fi
  rm -f /tmp/qa-skills-pull-err

  if [ "$stashed" -eq 1 ]; then
    if ! git -C "$script_dir" stash pop >/dev/null 2>&1; then
      echo ""
      echo "Pull succeeded, but restoring your local edits hit a conflict."
      echo "Files with conflict markers:"
      git -C "$script_dir" diff --name-only --diff-filter=U | sed 's/^/  /'
      echo ""
      echo "Resolve manually:"
      echo "  git -C $script_dir add <file> && git -C $script_dir stash drop"
      echo "Or discard your local version:"
      echo "  git -C $script_dir checkout -- <file> && git -C $script_dir stash drop"
      # Exit 0 — the pull itself succeeded; user just needs to resolve content conflict.
      return 0
    fi
  fi

  local after_version
  after_version="$(cat "$VERSION_FILE" 2>/dev/null || echo "unknown")"

  if [ "$before_version" = "$after_version" ]; then
    echo "Already up to date ($before_version)."
  else
    echo "  before: $before_version"
    echo "  after:  $after_version"
  fi

  if [ "$pre_pull" != "$(git -C "$script_dir" rev-parse HEAD 2>/dev/null)" ]; then
    echo "Running setup..."
    if ! bash "$script_dir/setup" --ci; then
      echo "Error: setup failed. To restore: git reset --hard $pre_pull" >&2
      exit 1
    fi
  else
    echo "No changes — skipping setup."
  fi

  # Post-upgrade reindex so first retrieve is cheap. Non-fatal.
  if [ -x "$script_dir/skills/strategy-knowledge/scripts/run.sh" ]; then
    echo "Reindexing knowledge..."
    bash "$script_dir/skills/strategy-knowledge/scripts/run.sh" reindex || \
      echo "  [WARN] reindex failed — lazy rebuild will retry on next retrieve."
  fi
}
```

- [ ] **Step 4: Run test**

Run: `npx vitest run bin/qa-skills.test.mjs -t "dirty tree, upstream advances"`
Expected: PASS. User edit preserved, upstream article pulled in.

- [ ] **Step 5: Re-run the earlier clean-tree test**

Run: `npx vitest run bin/qa-skills.test.mjs -t "Already up to date"`
Expected: PASS. `_update()` still handles clean trees.

- [ ] **Step 6: Commit**

```bash
git add bin/qa-skills bin/qa-skills.test.mjs
git commit -m "feat(qa-skills): stash/pull/pop in _update to preserve local edits"
```

---

## Task 8: `_update()` — FF-rejection guidance

**Files:**
- Modify: `bin/qa-skills.test.mjs`

- [ ] **Step 1: Add failing test for FF-rejection (local unpushed commits)**

Add inside the `describe('qa-skills update', …)` block:

```javascript
  it('local commits diverge from upstream: prints rebase guidance and exits 1', () => {
    const bin = join(home, 'bin', 'qa-skills')
    // Upstream advances
    writeFileSync(join(upstream, 'knowledge', 'domain', 'up.md'), `---
title: Up
type: domain
tags: [up]
source: "upstream/up"
status: reviewed
created_at: "2026-04-19T00:00:00Z"
updated_at: "2026-04-19T00:00:00Z"
---

# Up
`)
    spawnSync('git', ['-C', upstream, 'add', '-A'], { encoding: 'utf8' })
    spawnSync('git', ['-C', upstream, 'commit', '-q', '-m', 'up'], {
      encoding: 'utf8',
      env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' },
    })
    // Local commits (user's contribution-in-progress)
    writeFileSync(join(home, 'knowledge', 'domain', 'local.md'), `---
title: Local
type: domain
tags: [local]
source: "local/local"
status: reviewed
created_at: "2026-04-19T00:00:00Z"
updated_at: "2026-04-19T00:00:00Z"
---

# Local
`)
    spawnSync('git', ['-C', home, 'add', '-A'], { encoding: 'utf8' })
    spawnSync('git', ['-C', home, 'commit', '-q', '-m', 'local'], {
      encoding: 'utf8',
      env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' },
    })

    const r = spawnSync('bash', [bin, 'update'], {
      cwd: home,
      encoding: 'utf8',
      env: { ...process.env, CI: 'true' },
    })
    expect(r.status).toBe(1)
    expect(r.stdout + r.stderr).toMatch(/rebase/)
    expect(r.stdout + r.stderr).toContain('pull --rebase')
  })
```

- [ ] **Step 2: Run test**

Run: `npx vitest run bin/qa-skills.test.mjs -t "local commits diverge"`
Expected: PASS — Task 7's `_update()` already covers this path.

- [ ] **Step 3: Commit (test-only, already covered)**

```bash
git add bin/qa-skills.test.mjs
git commit -m "test(qa-skills): cover FF-rejection with rebase guidance"
```

---

## Task 9: `_update()` — stash-pop conflict path

**Files:**
- Modify: `bin/qa-skills.test.mjs`

- [ ] **Step 1: Add failing test for concurrent edits on the same article**

Add inside the `describe('qa-skills update', …)` block:

```javascript
  it('both sides edit the same article: prints conflict guidance, exits 0', () => {
    const bin = join(home, 'bin', 'qa-skills')
    // Upstream edits seed.md
    writeFileSync(join(upstream, 'knowledge', 'domain', 'seed.md'), `---
title: Seed (upstream change)
type: domain
tags: [seed]
source: "upstream/seed"
status: reviewed
created_at: "2026-04-19T00:00:00Z"
updated_at: "2026-04-19T00:00:00Z"
---

# Seed
Upstream edited.
`)
    spawnSync('git', ['-C', upstream, 'add', '-A'], { encoding: 'utf8' })
    spawnSync('git', ['-C', upstream, 'commit', '-q', '-m', 'edit seed'], {
      encoding: 'utf8',
      env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' },
    })
    // Local edits the same article (uncommitted)
    writeFileSync(join(home, 'knowledge', 'domain', 'seed.md'), `---
title: Seed (local change)
type: domain
tags: [seed]
source: "upstream/seed"
status: reviewed
created_at: "2026-04-19T00:00:00Z"
updated_at: "2026-04-19T00:00:00Z"
---

# Seed
Locally edited.
`)

    const r = spawnSync('bash', [bin, 'update'], {
      cwd: home,
      encoding: 'utf8',
      env: { ...process.env, CI: 'true' },
    })
    expect(r.status).toBe(0)
    expect(r.stdout + r.stderr).toMatch(/conflict/i)
    expect(r.stdout + r.stderr).toContain('stash drop')
    // Conflict markers present
    const seed = readFileSync(join(home, 'knowledge', 'domain', 'seed.md'), 'utf-8')
    expect(seed).toMatch(/<<<<<<< /)
    expect(seed).toMatch(/>>>>>>> /)
  })
```

- [ ] **Step 2: Run test**

Run: `npx vitest run bin/qa-skills.test.mjs -t "both sides edit the same article"`
Expected: PASS — the stash-pop conflict branch is already in `_update()`.

- [ ] **Step 3: Commit (test-only)**

```bash
git add bin/qa-skills.test.mjs
git commit -m "test(qa-skills): cover stash-pop conflict path"
```

---

## Task 10: End-to-end bash integration test

**Files:**
- Create: `tests/qa-skills-upgrade-flow.sh`

- [ ] **Step 1: Write the integration script**

Create `tests/qa-skills-upgrade-flow.sh`:

```bash
#!/usr/bin/env bash
# tests/qa-skills-upgrade-flow.sh — End-to-end integration for qa-skills update.
# Run: bash tests/qa-skills-upgrade-flow.sh
set -uo pipefail

PASS=0; FAIL=0
ok()  { echo "  [PASS] $1"; (( PASS++ )) || true; }
nok() { echo "  [FAIL] $1"; (( FAIL++ )) || true; }

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
QA_BIN="$ROOT/bin/qa-skills"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

UPSTREAM="$WORK/upstream"
HOME_CLONE="$WORK/home"

# ── Build upstream ────────────────────────────────────────────────────────────
git init -q -b main "$UPSTREAM"
echo '0.1.0' > "$UPSTREAM/VERSION"
mkdir -p "$UPSTREAM/knowledge/domain" "$UPSTREAM/knowledge/operational"
cat > "$UPSTREAM/knowledge/domain/seed.md" <<'MD'
---
title: Seed
type: domain
tags: [seed]
source: "upstream/seed"
status: reviewed
created_at: "2026-04-19T00:00:00Z"
updated_at: "2026-04-19T00:00:00Z"
---

# Seed
MD
echo '#!/usr/bin/env bash' > "$UPSTREAM/setup"
chmod +x "$UPSTREAM/setup"
git -C "$UPSTREAM" -c user.name=t -c user.email=t@t add -A
git -C "$UPSTREAM" -c user.name=t -c user.email=t@t commit -q -m seed

git clone -q "$UPSTREAM" "$HOME_CLONE"
mkdir -p "$HOME_CLONE/bin"
cp "$QA_BIN" "$HOME_CLONE/bin/qa-skills"
chmod +x "$HOME_CLONE/bin/qa-skills"

# ── Scenario 1: clean tree, no upstream changes ───────────────────────────────
echo ""
echo "=== 1. clean tree, no upstream changes ==="
OUT=$(cd "$HOME_CLONE" && CI=true bash "$HOME_CLONE/bin/qa-skills" update 2>&1)
echo "$OUT" | grep -q "Already up to date" && ok "prints 'Already up to date'" \
  || nok "expected 'Already up to date', got: $OUT"

# ── Scenario 2: dirty tree, upstream unrelated advance ────────────────────────
echo ""
echo "=== 2. dirty tree, upstream unrelated advance ==="
cat > "$UPSTREAM/knowledge/domain/new.md" <<'MD'
---
title: New
type: domain
tags: [new]
source: "upstream/new"
status: reviewed
created_at: "2026-04-19T00:00:00Z"
updated_at: "2026-04-19T00:00:00Z"
---

# New
MD
git -C "$UPSTREAM" -c user.name=t -c user.email=t@t add -A
git -C "$UPSTREAM" -c user.name=t -c user.email=t@t commit -q -m "add new"
echo "Local edit." >> "$HOME_CLONE/knowledge/domain/seed.md"

OUT=$(cd "$HOME_CLONE" && CI=true bash "$HOME_CLONE/bin/qa-skills" update 2>&1)
EC=$?
[ "$EC" = "0" ] && ok "update exits 0" || nok "update exited $EC"
grep -q 'Local edit.' "$HOME_CLONE/knowledge/domain/seed.md" \
  && ok "local edit preserved" \
  || nok "local edit lost"
[ -f "$HOME_CLONE/knowledge/domain/new.md" ] \
  && ok "upstream article pulled in" \
  || nok "upstream article missing"

# ── Summary ───────────────────────────────────────────────────────────────────
echo ""
echo "Passed: $PASS / $((PASS + FAIL))"
[ "$FAIL" = "0" ]
```

- [ ] **Step 2: Make it executable and run it**

```bash
chmod +x tests/qa-skills-upgrade-flow.sh
bash tests/qa-skills-upgrade-flow.sh
```

Expected: All scenarios PASS, exit status 0.

- [ ] **Step 3: Commit**

```bash
git add tests/qa-skills-upgrade-flow.sh
git commit -m "test(qa-skills): end-to-end bash integration for update flow"
```

---

## Task 11: Changelog and README polish

**Files:**
- Modify: `skills/strategy-knowledge/CHANGELOG.md`

- [ ] **Step 1: Append a new entry**

Open `skills/strategy-knowledge/CHANGELOG.md` and add at the top, under the latest header:

```markdown
## Upgrade conflict resolution

- `_catalog.json` and `_index.md` are now gitignored and regenerate on demand. `retrieve` auto-rebuilds when the catalog is missing or its `content_hash` no longer matches the articles on disk.
- `qa-skills update` stashes local edits, pulls, and pops — preserving article edits across upgrades. Concurrent edits on the same article surface as standard git conflict markers with resolution guidance in the output.
- `qa-skills update` runs `reindex` after a successful pull so the first retrieve doesn't pay the rebuild cost.
```

- [ ] **Step 2: Commit**

```bash
git add skills/strategy-knowledge/CHANGELOG.md
git commit -m "docs(strategy-knowledge): changelog for upgrade conflict fix"
```

---

## Task 12: Full suite sanity run

- [ ] **Step 1: Run vitest**

```bash
npx vitest run
```

Expected: all tests PASS including the new ones.

- [ ] **Step 2: Run bash integration tests**

```bash
bash tests/qa-skills-upgrade-flow.sh
bash tests/qa-skills-update-check.sh
```

Expected: both exit 0.

- [ ] **Step 3: Dry-run the upgrade against a local scratch clone**

```bash
TMP=$(mktemp -d)
git clone . "$TMP/qs-test"
cd "$TMP/qs-test"
echo "note" >> knowledge/domain/session-timeout-handling.md
CI=true bash bin/qa-skills update
grep -q "note" knowledge/domain/session-timeout-handling.md && echo "edit preserved"
cd -
rm -rf "$TMP"
```

Expected: "edit preserved" prints; exit 0.

No commit for Task 12 — it's a verification gate.

---

## Self-Review Notes

**Spec coverage:**
- §Design.1 gitignore + untrack → Task 5
- §Design.2 stash/pull/pop → Tasks 6, 7, 8, 9
- §Design.3 lazy rebuild → Tasks 1, 3, 4
- §Design.4 post-pull reindex → baked into Task 7
- §Testing.Unit wikiRetrieval → Tasks 3, 4
- §Testing.Unit `_update()` → Tasks 6, 7, 8, 9
- §Testing.Integration → Task 10
- §Testing.Migration → covered by Task 5 + Task 7's dirty-tree scenario (modified tracked files survive the untrack + pull)

**Type consistency:** `writeCatalogAndIndex(knowledgeDir, catalog)` signature is identical in Tasks 1, 2, 3, 4. The `stashed` local variable is introduced in Task 7 and not referenced elsewhere. No cross-task mismatches.

**Placeholder scan:** No TBDs, no "similar to", every step with code shows the code.
