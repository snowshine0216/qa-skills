# fix-script-failure Phase 3 — WDIO Replay with Pause Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the current "manual playwright-cli stepping" Phase 3 browser-verification flow in `fix-script-failure` with a "WDIO-replay-with-pause" flow that drives the actual spec, pauses at the failing step, and lets the agent inspect via playwright-cli attached to WDIO's Chrome.

**Architecture:** Inject a marker-bracketed `await new Promise((r) => setTimeout(r, 3600000))` into the failing spec right above the failing line, spawn `npx wdio run --tcList=$TC_ID` in the background, poll the WDIO log for a console marker indicating the pause was reached, discover WDIO's random Chrome CDP port, attach `playwright-cli` to it, inspect the live failing UI, apply the fix, mechanically remove the pause via marker-bracketed deletion, then proceed to the existing Phase 4 verify+push (which already does a real WDIO run). Keep `playwright-cli` as the inspection tool of choice and keep the existing manual-stepping reference docs as a fallback path for cases where WDIO replay can't reach the failing step (broken login, service down, env-cred missing). The change is additive at the script level (new helper scripts, new reference doc) plus targeted edits to `SKILL.md` Phase 3 and `lint_run_dir.sh`.

**Tech Stack:** Node.js 22+ ESM, Vitest (unit tests for `.mjs`), bash (helper scripts + bash unit tests under `tests/`), WDIO (existing), playwright-cli (existing), `lsof`/`curl` for CDP port discovery.

---

## Background and design notes

These notes are for the implementer; they are not tasks. They explain why each piece is the way it is.

### Why marker comments and not git stash

The Phase 3 sequence is: (1) inject pause → (2) run WDIO with pause on disk → (3) inspect → (4) apply the actual fix to the same spec file → (5) remove pause but keep fix → (6) commit fix only. By step 5 the spec has *two* edits stacked. `git stash` would save both; `git checkout --` would revert both. Neither preserves the fix while removing the pause. Marker-bracketed comments (`// [fsf-pause-begin]` … `// [fsf-pause-end]`) are deterministic, surgical, idempotent, and easy to grep for.

### Why a `console.log('[fsf-pause] reached')` marker

The agent needs to know when the WDIO process has *reached* the pause (vs. still doing setup). Polling the log for a fixed string is robust and doesn't require IPC.

### Why a separate `find_chrome_cdp.sh`

WDIO/chromedriver launches Chrome with `--remote-debugging-port=0` (random port). The agent has to discover it. Hard-coded `9222` doesn't work. The OpenClaw extension also listens on `9224`, which `lsof` reports — that needs to be skipped.

### What we are NOT changing

- Phase 1 (init), Phase 2 (planner subagent), Phase 4 (verify+push), commit message format, progress.json schema.
- The `fix-batch` outer loop.
- `references/phase4-playwright-snippets.md` — still useful for inspection patterns.

### Three diagnostic patterns we discovered (all stay supported)

1. **Single-pause-and-inspect** (default in this plan) — one pause at the failing line, agent attaches and inspects.
2. **TRACE instrumentation** (no pause; multi-step) — inject `console.log('[TRACE] label | k=v')` calls at multiple points; one full WDIO run produces a state trajectory in the log. This plan documents it but doesn't add tooling for it (it's just `console.log`).
3. **Release-flag checkpoints** (interactive multi-point) — `await browser.waitUntil(() => browser.execute(() => window.__TC_REL >= N))`; agent releases via `playwright-cli eval`. This plan documents it; tooling is future work.

---

## File Structure

### Files to create

| Path | Responsibility |
|------|----------------|
| `.claude/skills/fix-script-failure/references/phase3-wdio-replay.md` | New reference doc: how to inject a pause, run WDIO, attach playwright-cli, inspect, apply fix, remove pause. Documents all three diagnostic patterns. |
| `.claude/skills/fix-script-failure/scripts/lib/inject_pause.mjs` | Idempotently insert a marker-bracketed pause block above a target line in a spec file. Locates the line via a `locatorSnippet` (unique substring). |
| `.claude/skills/fix-script-failure/scripts/lib/remove_pause.mjs` | Idempotently strip the marker-bracketed pause block from a spec file. No-op if no markers. |
| `.claude/skills/fix-script-failure/scripts/lib/find_chrome_cdp.sh` | Discover WDIO's Chrome CDP URL. Scans `lsof` for Google Chrome listeners, skips port 9224, verifies via `curl /json/version`. Echoes `http://localhost:$PORT`. Accepts `LSOF_OVERRIDE` env var for testability. |
| `.claude/skills/fix-script-failure/scripts/lib/kill_wdio.sh` | Cleanly stop the paused WDIO process and chromedriver. Takes a TC_ID. |
| `.claude/skills/fix-script-failure/scripts/test/inject_pause.test.mjs` | Vitest unit tests for `inject_pause.mjs`. |
| `.claude/skills/fix-script-failure/scripts/test/remove_pause.test.mjs` | Vitest unit tests for `remove_pause.mjs`. |
| `.claude/skills/fix-script-failure/scripts/test/find_chrome_cdp.test.sh` | Bash unit tests for `find_chrome_cdp.sh` (uses `LSOF_OVERRIDE` to fake `lsof` output). |
| `.claude/skills/fix-batch/scripts/test/lint_run_dir_pause_marker.test.sh` | Bash unit test for the new lint check (rejects outcomes when a pause marker is left in the spec). |

### Files to modify

| Path | Change |
|------|--------|
| `.claude/skills/fix-script-failure/SKILL.md` | Replace **Browser Tool Detection** section's "playwright-cli stepping" emphasis with WDIO-replay-as-default + playwright-cli-as-inspection. Replace **Phase 3 step 2** ("Open browser and navigate to the failing UI state by following the steps defined in failed spec file") with the WDIO-replay flow. Add `phase3-wdio-replay.md` to the **References** table. |
| `.claude/skills/fix-script-failure/references/phase3a-login.md` | Add deprecation banner at top: "**FALLBACK ONLY** — default Phase 3 uses WDIO replay (see `phase3-wdio-replay.md`). Use this only if WDIO replay can't reach the failing step (broken login, etc.)." |
| `.claude/skills/fix-script-failure/references/phase3b-navigation.md` | Same deprecation banner. |
| `.claude/skills/fix-script-failure/references/phase3c-report-step-actions.md` | Same deprecation banner; also note: "Do not add new mapping rows — they rot. Use the WDIO-replay default instead." |
| `.claude/skills/fix-batch/scripts/lint_run_dir.sh` | Add a guard: if outcome is `completed` or `push_error`, scan the spec file referenced by `init.json` for `[fsf-pause-begin]`. If found, exit 1 with a clear message. |

---

## Task 1: Add `phase3-wdio-replay.md` reference doc

**Files:**
- Create: `.claude/skills/fix-script-failure/references/phase3-wdio-replay.md`

This is a doc-only task. No tests, no code. The doc explains the new flow so the agent has a single place to look up the procedure.

- [ ] **Step 1: Write the reference doc**

```markdown
---
name: phase3-wdio-replay
description: Default Phase 3 browser verification — inject a pause into the failing spec, run WDIO, attach playwright-cli to its Chrome, inspect, apply fix, remove pause.
type: reference
---

# Phase 3 — WDIO Replay with Pause (default)

This is the default Phase 3 browser-verification flow for `fix-script-failure`.
It replaces the prior "manually walk the spec via playwright-cli" approach for
all cases where WDIO can reach the failing step.

## When to use this (default)

Use WDIO replay when the failing step is reachable by running the spec from
its start. This covers nearly all realistic cases: data drift, label change,
selector rot, cell-position drift, sort no-op, undo/redo race, etc.

## When to fall back to manual stepping

Fall back to `phase3a-login.md` / `phase3b-navigation.md` /
`phase3c-report-step-actions.md` only when WDIO replay can't reach the failing
step:

- Login is genuinely broken (LOGIN_ERROR returned by Phase 4 already)
- Service unreachable (SERVICE_UNAVAILABLE)
- Test environment credentials missing
- The spec's `beforeAll` itself hangs

## The flow

### 1. Inject the pause

```bash
node "$SKILL_ROOT/scripts/lib/inject_pause.mjs" \
  --spec "$SPEC_REPO/tests/wdio/specs/$SPEC_FILE" \
  --locator-snippet "<unique line from the failing step, e.g. an `await since(...)` call>"
```

The script wraps the target line with a marker-bracketed pause:

```javascript
// [fsf-pause-begin]
console.log('[fsf-pause] reached');
await new Promise((r) => setTimeout(r, 3600000));
// [fsf-pause-end]
<original target line stays here, immediately below>
```

The pause is idempotent — re-running on a file that already has a marker is a no-op.

### 2. Run WDIO in the background

```bash
LOG="$RUN_DIR/context/wdio_pause.log"
( cd "$SPEC_REPO/tests/wdio" && \
  RETRY=0 npx wdio run ./wdio.conf.ts \
    --specKind regression --tcList="$TC_ID" --baseUrl="$BASE_URL" \
    > "$LOG" 2>&1 & )
```

### 3. Poll for the pause marker

```bash
for i in $(seq 1 30); do
  sleep 10
  grep -q "\[fsf-pause\] reached" "$LOG" && break
done
```

If the marker doesn't appear within ~5 minutes, WDIO is failing during setup
(login error, env down, etc.). Fall back to manual stepping or escalate.

### 4. Discover the WDIO Chrome CDP port and attach

```bash
CDP_URL=$(bash "$SKILL_ROOT/scripts/lib/find_chrome_cdp.sh")
playwright-cli attach --cdp="$CDP_URL"
```

### 5. Inspect

Use existing playwright-cli inspection commands:

```bash
playwright-cli screenshot "$RUN_DIR/context/at_pause.png"
playwright-cli snapshot
playwright-cli eval '() => { /* DOM queries */ }'
```

### 6. Apply the fix

Edit the spec/locator/helper file with the actual fix. The pause is still in
place during this step — that's fine; we'll remove it next.

### 7. Remove the pause and stop WDIO

```bash
node "$SKILL_ROOT/scripts/lib/remove_pause.mjs" \
  --spec "$SPEC_REPO/tests/wdio/specs/$SPEC_FILE"

bash "$SKILL_ROOT/scripts/lib/kill_wdio.sh" "$TC_ID"
```

### 8. Commit and proceed to Phase 4

The committed diff contains *only* the fix — never the pause markers. The
`lint_run_dir.sh` guard double-checks this before allowing `outcome=completed`.

## Two other diagnostic patterns (keep these in mind)

### TRACE instrumentation — no pause, multi-step

For "what is happening at every step?" diagnoses, inject `console.log` calls
instead of pauses:

```javascript
console.log(`[TRACE] after addObjectToRows(Country) | rows=${JSON.stringify(rows)} | undoDis=${undoDis}`);
```

Run WDIO end-to-end (no pause); the full state trajectory is in the log.
Best for diagnosing "where in the chain does state diverge?".

### Release-flag checkpoints — interactive multi-point

For BEFORE/AFTER pairs around a failing operation:

```javascript
console.log('[CHECKPOINT-1] BEFORE clickUndo');
await browser.waitUntil(
  async () => (await browser.execute(() => window.__TC_REL || 0)) >= 1,
  { timeout: 600000, interval: 500 }
);
```

The agent releases by:

```bash
playwright-cli eval "() => { window.__TC_REL = 1; return window.__TC_REL; }"
```

This was used during the TC97485_22 investigation to inspect undo/redo
state pairs. Tooling for it is future work; for now, it's a manual pattern.

## Hygiene rules

- The pause edit is *transient*. The committed diff must contain only the real fix.
- Always run `remove_pause.mjs` before `git add` / `git commit`. The
  `lint_run_dir.sh` guard catches misuse.
- Always run `kill_wdio.sh` before leaving Phase 3. Stale WDIO processes
  hold the SPEC_REPO file open and conflict with subsequent runs.
- The pause sleeps for 1 hour. If you need longer, kill+restart with the
  pause still in place.
```

- [ ] **Step 2: Verify the doc renders correctly**

Run: `head -100 .claude/skills/fix-script-failure/references/phase3-wdio-replay.md`
Expected: clean YAML frontmatter, then the section headings shown above.

- [ ] **Step 3: Commit**

```bash
git add .claude/skills/fix-script-failure/references/phase3-wdio-replay.md
git commit -m "docs(fix-script-failure): add phase3-wdio-replay reference (default flow)"
```

---

## Task 2: Implement `inject_pause.mjs` (TDD)

**Files:**
- Create: `.claude/skills/fix-script-failure/scripts/lib/inject_pause.mjs`
- Test: `.claude/skills/fix-script-failure/scripts/test/inject_pause.test.mjs`

The script takes `--spec <path>` and `--locator-snippet <text>` and inserts a
marker-bracketed pause block on the line *above* the matched line. It is
idempotent (skip if marker already present). It fails if the snippet matches
zero lines or more than one line.

- [ ] **Step 1: Write the failing test file**

Create `.claude/skills/fix-script-failure/scripts/test/inject_pause.test.mjs`:

```javascript
import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const SCRIPT = join(import.meta.dirname, '..', 'lib', 'inject_pause.mjs');

function run(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
}

describe('inject_pause.mjs', () => {
  let dir;
  let specPath;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'inject-pause-'));
    specPath = join(dir, 'sample.spec.js');
  });

  it('inserts a pause block above the matched line', () => {
    writeFileSync(
      specPath,
      [
        'describe("foo", () => {',
        '    it("bar", async () => {',
        '        await reportToolbar.clickUndo(true);',
        '        await since("a").expect(1).toBe(1);',
        '    });',
        '});',
        '',
      ].join('\n'),
    );

    const r = run(['--spec', specPath, '--locator-snippet', 'await since("a")']);
    expect(r.status, r.stderr).toBe(0);

    const out = readFileSync(specPath, 'utf8');
    expect(out).toMatch(/\[fsf-pause-begin\]/);
    expect(out).toMatch(/\[fsf-pause-end\]/);
    expect(out).toMatch(/await new Promise\(\(r\) => setTimeout\(r, 3600000\)\);/);
    // The original target line is still present, after the pause block.
    const linesAfter = out.split('\n');
    const beginIdx = linesAfter.findIndex((l) => l.includes('[fsf-pause-begin]'));
    const endIdx = linesAfter.findIndex((l) => l.includes('[fsf-pause-end]'));
    const targetIdx = linesAfter.findIndex((l) => l.includes('await since("a")'));
    expect(beginIdx).toBeGreaterThan(-1);
    expect(endIdx).toBeGreaterThan(beginIdx);
    expect(targetIdx).toBe(endIdx + 1);
  });

  it('preserves indentation of the target line', () => {
    writeFileSync(
      specPath,
      ['            await reportToolbar.clickUndo(true);', ''].join('\n'),
    );

    const r = run(['--spec', specPath, '--locator-snippet', 'reportToolbar.clickUndo']);
    expect(r.status).toBe(0);
    const out = readFileSync(specPath, 'utf8');
    const beginLine = out.split('\n').find((l) => l.includes('[fsf-pause-begin]'));
    expect(beginLine.startsWith('            ')).toBe(true);
  });

  it('is idempotent: no-op when marker already present', () => {
    writeFileSync(
      specPath,
      [
        '        // [fsf-pause-begin]',
        '        console.log("[fsf-pause] reached");',
        '        await new Promise((r) => setTimeout(r, 3600000));',
        '        // [fsf-pause-end]',
        '        await reportToolbar.clickUndo(true);',
        '',
      ].join('\n'),
    );
    const before = readFileSync(specPath, 'utf8');
    const r = run(['--spec', specPath, '--locator-snippet', 'reportToolbar.clickUndo']);
    expect(r.status).toBe(0);
    expect(readFileSync(specPath, 'utf8')).toBe(before);
  });

  it('fails when locator snippet matches zero lines', () => {
    writeFileSync(specPath, ['const x = 1;', ''].join('\n'));
    const r = run(['--spec', specPath, '--locator-snippet', 'this-does-not-exist']);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/no match/i);
  });

  it('fails when locator snippet matches more than one line', () => {
    writeFileSync(
      specPath,
      ['await since("a")', 'await since("a")', ''].join('\n'),
    );
    const r = run(['--spec', specPath, '--locator-snippet', 'await since("a")']);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/multiple matches/i);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run:
```bash
cd .claude/skills/fix-script-failure
npx vitest run scripts/test/inject_pause.test.mjs
```
Expected: FAIL with "Cannot find module" / ENOENT for `inject_pause.mjs`.

- [ ] **Step 3: Write the minimal implementation**

Create `.claude/skills/fix-script-failure/scripts/lib/inject_pause.mjs`:

```javascript
#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';

const args = parseArgs(process.argv.slice(2));
const spec = mustGet(args, 'spec');
const locatorSnippet = mustGet(args, 'locator-snippet');

const content = readFileSync(spec, 'utf8');

if (content.includes('[fsf-pause-begin]')) {
  // Idempotent — already has a pause.
  process.exit(0);
}

const lines = content.split('\n');
const matchIndices = [];
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes(locatorSnippet)) matchIndices.push(i);
}

if (matchIndices.length === 0) {
  console.error(`inject_pause: no match for locator snippet: ${locatorSnippet}`);
  process.exit(1);
}
if (matchIndices.length > 1) {
  console.error(
    `inject_pause: multiple matches (${matchIndices.length}) for locator snippet: ${locatorSnippet}`,
  );
  process.exit(1);
}

const targetIdx = matchIndices[0];
const targetLine = lines[targetIdx];
const indent = targetLine.match(/^\s*/)[0];

const pauseBlock = [
  `${indent}// [fsf-pause-begin]`,
  `${indent}console.log('[fsf-pause] reached');`,
  `${indent}await new Promise((r) => setTimeout(r, 3600000));`,
  `${indent}// [fsf-pause-end]`,
];

const newLines = [...lines.slice(0, targetIdx), ...pauseBlock, ...lines.slice(targetIdx)];
writeFileSync(spec, newLines.join('\n'));
process.exit(0);

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      out[argv[i].slice(2)] = argv[i + 1];
      i++;
    }
  }
  return out;
}

function mustGet(obj, key) {
  if (!obj[key]) {
    console.error(`inject_pause: missing required --${key}`);
    process.exit(1);
  }
  return obj[key];
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run:
```bash
cd .claude/skills/fix-script-failure
npx vitest run scripts/test/inject_pause.test.mjs
```
Expected: PASS — 5 passing.

- [ ] **Step 5: Commit**

```bash
git add .claude/skills/fix-script-failure/scripts/lib/inject_pause.mjs \
        .claude/skills/fix-script-failure/scripts/test/inject_pause.test.mjs
git commit -m "feat(fix-script-failure): add inject_pause.mjs (Phase 3 WDIO replay)"
```

---

## Task 3: Implement `remove_pause.mjs` (TDD)

**Files:**
- Create: `.claude/skills/fix-script-failure/scripts/lib/remove_pause.mjs`
- Test: `.claude/skills/fix-script-failure/scripts/test/remove_pause.test.mjs`

The script takes `--spec <path>` and removes the marker-bracketed pause block,
leaving everything else untouched. No-op if no markers present. Fails (exit 1)
if a `begin` is present without a matching `end` or vice versa (corrupted state).

- [ ] **Step 1: Write the failing test file**

Create `.claude/skills/fix-script-failure/scripts/test/remove_pause.test.mjs`:

```javascript
import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const SCRIPT = join(import.meta.dirname, '..', 'lib', 'remove_pause.mjs');

function run(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
}

describe('remove_pause.mjs', () => {
  let dir;
  let specPath;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'remove-pause-'));
    specPath = join(dir, 'sample.spec.js');
  });

  it('removes a marker-bracketed pause block', () => {
    writeFileSync(
      specPath,
      [
        '        // [fsf-pause-begin]',
        '        console.log("[fsf-pause] reached");',
        '        await new Promise((r) => setTimeout(r, 3600000));',
        '        // [fsf-pause-end]',
        '        await reportToolbar.clickUndo(true);',
        '',
      ].join('\n'),
    );
    const r = run(['--spec', specPath]);
    expect(r.status, r.stderr).toBe(0);
    const out = readFileSync(specPath, 'utf8');
    expect(out).not.toMatch(/fsf-pause/);
    expect(out).toMatch(/await reportToolbar\.clickUndo/);
  });

  it('is a no-op when no markers are present', () => {
    const before = ['const x = 1;', ''].join('\n');
    writeFileSync(specPath, before);
    const r = run(['--spec', specPath]);
    expect(r.status).toBe(0);
    expect(readFileSync(specPath, 'utf8')).toBe(before);
  });

  it('fails on corrupted state (begin without end)', () => {
    writeFileSync(
      specPath,
      ['// [fsf-pause-begin]', 'await new Promise(...);', ''].join('\n'),
    );
    const r = run(['--spec', specPath]);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/unmatched/i);
  });

  it('fails on corrupted state (end without begin)', () => {
    writeFileSync(specPath, ['// [fsf-pause-end]', ''].join('\n'));
    const r = run(['--spec', specPath]);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/unmatched/i);
  });

  it('removes multiple separate pause blocks', () => {
    writeFileSync(
      specPath,
      [
        '// [fsf-pause-begin]',
        'await new Promise((r) => setTimeout(r, 3600000));',
        '// [fsf-pause-end]',
        'const a = 1;',
        '// [fsf-pause-begin]',
        'await new Promise((r) => setTimeout(r, 3600000));',
        '// [fsf-pause-end]',
        'const b = 2;',
        '',
      ].join('\n'),
    );
    const r = run(['--spec', specPath]);
    expect(r.status).toBe(0);
    const out = readFileSync(specPath, 'utf8');
    expect(out).not.toMatch(/fsf-pause/);
    expect(out).toMatch(/const a = 1;/);
    expect(out).toMatch(/const b = 2;/);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run:
```bash
cd .claude/skills/fix-script-failure
npx vitest run scripts/test/remove_pause.test.mjs
```
Expected: FAIL with "Cannot find module" / ENOENT for `remove_pause.mjs`.

- [ ] **Step 3: Write the minimal implementation**

Create `.claude/skills/fix-script-failure/scripts/lib/remove_pause.mjs`:

```javascript
#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';

const args = parseArgs(process.argv.slice(2));
const spec = mustGet(args, 'spec');

const content = readFileSync(spec, 'utf8');
const lines = content.split('\n');

const out = [];
let inBlock = false;
let beginCount = 0;
let endCount = 0;

for (const line of lines) {
  if (line.includes('[fsf-pause-begin]')) {
    if (inBlock) {
      console.error('remove_pause: unmatched [fsf-pause-begin] (nested begin)');
      process.exit(1);
    }
    inBlock = true;
    beginCount++;
    continue;
  }
  if (line.includes('[fsf-pause-end]')) {
    if (!inBlock) {
      console.error('remove_pause: unmatched [fsf-pause-end] (end without begin)');
      process.exit(1);
    }
    inBlock = false;
    endCount++;
    continue;
  }
  if (!inBlock) out.push(line);
}

if (inBlock) {
  console.error('remove_pause: unmatched [fsf-pause-begin] (no closing end)');
  process.exit(1);
}
if (beginCount !== endCount) {
  console.error(
    `remove_pause: unmatched begin/end counts (${beginCount} begins, ${endCount} ends)`,
  );
  process.exit(1);
}

writeFileSync(spec, out.join('\n'));
process.exit(0);

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      out[argv[i].slice(2)] = argv[i + 1];
      i++;
    }
  }
  return out;
}

function mustGet(obj, key) {
  if (!obj[key]) {
    console.error(`remove_pause: missing required --${key}`);
    process.exit(1);
  }
  return obj[key];
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run:
```bash
cd .claude/skills/fix-script-failure
npx vitest run scripts/test/remove_pause.test.mjs
```
Expected: PASS — 5 passing.

- [ ] **Step 5: Commit**

```bash
git add .claude/skills/fix-script-failure/scripts/lib/remove_pause.mjs \
        .claude/skills/fix-script-failure/scripts/test/remove_pause.test.mjs
git commit -m "feat(fix-script-failure): add remove_pause.mjs (Phase 3 WDIO replay)"
```

---

## Task 4: Implement `find_chrome_cdp.sh` (TDD)

**Files:**
- Create: `.claude/skills/fix-script-failure/scripts/lib/find_chrome_cdp.sh`
- Test: `.claude/skills/fix-script-failure/scripts/test/find_chrome_cdp.test.sh`

The script discovers WDIO's Chrome CDP URL by scanning `lsof -nP -iTCP -sTCP:LISTEN`
for Google Chrome listeners, skipping port 9224 (OpenClaw extension), verifying with
`curl /json/version`. For testability, the script accepts an `LSOF_OVERRIDE` env var
that, if set, is treated as the literal `lsof` output.

- [ ] **Step 1: Write the failing test file**

Create `.claude/skills/fix-script-failure/scripts/test/find_chrome_cdp.test.sh`:

```bash
#!/usr/bin/env bash
# Bash unit test for find_chrome_cdp.sh
set -euo pipefail

SCRIPT="$(cd "$(dirname "$0")" && pwd)/../lib/find_chrome_cdp.sh"

# 1. Skips port 9224 (OpenClaw extension), picks the next Google Chrome port.
#    Passes when the chosen port responds to /json/version.
test_skips_9224_picks_next_google_port() {
  # Start a fake CDP server on a random port that returns valid /json/version JSON
  PORT_REAL=$(python3 -c 'import socket;s=socket.socket();s.bind(("",0));print(s.getsockname()[1]);s.close()')
  python3 - <<PY > /tmp/fcc-fake-cdp.log 2>&1 &
import json, http.server
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/json/version":
            body = json.dumps({"Browser":"Chrome/test","webSocketDebuggerUrl":"ws://localhost:${PORT_REAL}/devtools"}).encode()
            self.send_response(200); self.send_header("Content-Type","application/json")
            self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
        else:
            self.send_response(404); self.end_headers()
    def log_message(self, *a, **kw): pass
http.server.HTTPServer(("127.0.0.1", ${PORT_REAL}), H).serve_forever()
PY
  FAKE_PID=$!
  trap "kill $FAKE_PID 2>/dev/null || true" RETURN
  sleep 0.5

  # Build a fake lsof output: 9224 first (must be skipped), then the real fake CDP port.
  export LSOF_OVERRIDE=$(printf 'Google     1019 user  170u  IPv4 0xaaa  0t0  TCP 127.0.0.1:9224 (LISTEN)\nGoogle    99999 user  170u  IPv4 0xbbb  0t0  TCP 127.0.0.1:%d (LISTEN)\n' "$PORT_REAL")

  out="$(bash "$SCRIPT")"
  expected="http://localhost:${PORT_REAL}"
  [ "$out" = "$expected" ] || { echo "FAIL: expected '$expected' got '$out'"; return 1; }
  echo "PASS: skips_9224_picks_next_google_port"
}

# 2. Exits non-zero when no Google Chrome listener is present.
test_no_chrome_listener() {
  export LSOF_OVERRIDE='Other      1234 user  10u  IPv4 0xccc  0t0  TCP 127.0.0.1:5000 (LISTEN)'
  if bash "$SCRIPT" 2>/dev/null; then
    echo "FAIL: expected non-zero exit"; return 1
  fi
  echo "PASS: no_chrome_listener"
}

# 3. Exits non-zero when the Google Chrome port doesn't respond to /json/version (only 9224).
test_only_9224_chrome_listener() {
  export LSOF_OVERRIDE='Google     1019 user  170u  IPv4 0xaaa  0t0  TCP 127.0.0.1:9224 (LISTEN)'
  if bash "$SCRIPT" 2>/dev/null; then
    echo "FAIL: expected non-zero exit"; return 1
  fi
  echo "PASS: only_9224_chrome_listener"
}

test_skips_9224_picks_next_google_port
test_no_chrome_listener
test_only_9224_chrome_listener
echo "All tests passed."
```

- [ ] **Step 2: Run the test to verify it fails**

Run:
```bash
bash .claude/skills/fix-script-failure/scripts/test/find_chrome_cdp.test.sh
```
Expected: FAIL — script does not exist.

- [ ] **Step 3: Write the minimal implementation**

Create `.claude/skills/fix-script-failure/scripts/lib/find_chrome_cdp.sh`:

```bash
#!/usr/bin/env bash
# find_chrome_cdp.sh — discover the WDIO-launched Chrome's CDP URL.
#
# Scans `lsof -nP -iTCP -sTCP:LISTEN` for Google Chrome listeners, skips port
# 9224 (OpenClaw extension), verifies each candidate via /json/version, and
# echoes the first valid CDP URL ("http://localhost:<port>") to stdout.
#
# Exit 0 on success (URL on stdout), 1 if no valid CDP found.
#
# For testability: if LSOF_OVERRIDE is set, its value is used as the lsof
# output instead of running `lsof`.
set -euo pipefail

if [[ -n "${LSOF_OVERRIDE:-}" ]]; then
  LSOF_OUT="$LSOF_OVERRIDE"
else
  LSOF_OUT="$(lsof -nP -iTCP -sTCP:LISTEN 2>/dev/null || true)"
fi

# Extract Google Chrome listening ports, skip 9224, in original order.
PORTS=()
while IFS= read -r line; do
  [[ "$line" == *Google* ]] || continue
  port="$(echo "$line" | grep -oE ':[0-9]+ \(LISTEN\)' | grep -oE '[0-9]+' | head -1)"
  [[ -n "$port" ]] || continue
  [[ "$port" == "9224" ]] && continue
  PORTS+=("$port")
done <<< "$LSOF_OUT"

for port in "${PORTS[@]}"; do
  if curl -sf --max-time 2 "http://localhost:$port/json/version" >/dev/null 2>&1; then
    echo "http://localhost:$port"
    exit 0
  fi
done

echo "find_chrome_cdp: no Chrome CDP endpoint found" >&2
exit 1
```

- [ ] **Step 4: Run the test to verify it passes**

Run:
```bash
chmod +x .claude/skills/fix-script-failure/scripts/lib/find_chrome_cdp.sh
bash .claude/skills/fix-script-failure/scripts/test/find_chrome_cdp.test.sh
```
Expected: `PASS: skips_9224_picks_next_google_port`, `PASS: no_chrome_listener`, `PASS: only_9224_chrome_listener`, `All tests passed.`

- [ ] **Step 5: Commit**

```bash
git add .claude/skills/fix-script-failure/scripts/lib/find_chrome_cdp.sh \
        .claude/skills/fix-script-failure/scripts/test/find_chrome_cdp.test.sh
git commit -m "feat(fix-script-failure): add find_chrome_cdp.sh (CDP port discovery)"
```

---

## Task 5: Implement `kill_wdio.sh` (no test, mechanical)

**Files:**
- Create: `.claude/skills/fix-script-failure/scripts/lib/kill_wdio.sh`

This script is a thin wrapper around `pkill`. There's no clean way to unit-test
it without spawning real processes. The script is short enough that visual review
is the verification.

- [ ] **Step 1: Write the script**

Create `.claude/skills/fix-script-failure/scripts/lib/kill_wdio.sh`:

```bash
#!/usr/bin/env bash
# kill_wdio.sh <tc_id>
#
# Stop the paused WDIO run for $tc_id and any chromedriver it spawned.
# Idempotent: exits 0 even if no process matches.
set -euo pipefail

TC_ID="${1:-}"
[[ -n "$TC_ID" ]] || { echo "Usage: kill_wdio.sh <tc_id>" >&2; exit 1; }

pkill -f "wdio.conf.ts.*--tcList=${TC_ID}" 2>/dev/null || true
# Brief wait for the WDIO process to release its chromedriver
sleep 1
pkill -f "chromedriver" 2>/dev/null || true
exit 0
```

- [ ] **Step 2: Verify the script runs**

```bash
chmod +x .claude/skills/fix-script-failure/scripts/lib/kill_wdio.sh
bash .claude/skills/fix-script-failure/scripts/lib/kill_wdio.sh TC00000
```
Expected: exit 0, no errors (no matching process).

- [ ] **Step 3: Commit**

```bash
git add .claude/skills/fix-script-failure/scripts/lib/kill_wdio.sh
git commit -m "feat(fix-script-failure): add kill_wdio.sh (Phase 3 cleanup)"
```

---

## Task 6: Add pause-marker guard to `lint_run_dir.sh` (TDD)

**Files:**
- Modify: `.claude/skills/fix-batch/scripts/lint_run_dir.sh`
- Test: `.claude/skills/fix-batch/scripts/test/lint_run_dir_pause_marker.test.sh`

Block `outcome=completed` (and `push_error`) if the spec file referenced by
`init.json` still contains a `[fsf-pause-begin]` marker. This catches "agent
forgot to remove the pause" errors.

- [ ] **Step 1: Write the failing test file**

Create `.claude/skills/fix-batch/scripts/test/lint_run_dir_pause_marker.test.sh`:

```bash
#!/usr/bin/env bash
# Bash unit test for the pause-marker check in lint_run_dir.sh.
set -euo pipefail

SCRIPT="$(cd "$(dirname "$0")" && pwd)/../lint_run_dir.sh"
TMP="$(mktemp -d)"
trap "rm -rf '$TMP'" EXIT

mkdir -p "$TMP/run/context"
mkdir -p "$TMP/spec_repo/tests/wdio/specs"

# Minimal init.json + iteration.json + commit-evidenced state for `completed`.
cat > "$TMP/run/context/init.json" <<JSON
{
  "tcId": "TC00000",
  "specFile": "ReportEditor_test.spec.js",
  "specRepo": "$TMP/spec_repo",
  "branch": "fix/test"
}
JSON
cat > "$TMP/run/context/iteration.json" <<JSON
{ "history": [{ "commitSha": "abc123" }] }
JSON
mkdir -p "$TMP/run/context"
cat > "$TMP/run/context/fix_plan.json" <<JSON
{ "errorType": "value_drift" }
JSON
cat > "$TMP/run/context/wdio_raw.txt" <<TXT
TC00000: passed.
TXT

# Failure case: spec file STILL has a pause marker.
cat > "$TMP/spec_repo/tests/wdio/specs/ReportEditor_test.spec.js" <<JS
describe('x', () => {
  it('y', async () => {
    // [fsf-pause-begin]
    await new Promise((r) => setTimeout(r, 3600000));
    // [fsf-pause-end]
    expect(1).toBe(1);
  });
});
JS

if bash "$SCRIPT" "$TMP/run" --outcome completed 2>/dev/null; then
  echo "FAIL: expected exit 1 when pause marker present, got exit 0"; exit 1
fi
echo "PASS: rejects completed when pause marker present"

# Success case: spec file is clean.
cat > "$TMP/spec_repo/tests/wdio/specs/ReportEditor_test.spec.js" <<JS
describe('x', () => {
  it('y', async () => {
    expect(1).toBe(1);
  });
});
JS

bash "$SCRIPT" "$TMP/run" --outcome completed
echo "PASS: accepts completed when spec is clean"
echo "All tests passed."
```

- [ ] **Step 2: Run the test to verify it fails**

Run:
```bash
bash .claude/skills/fix-batch/scripts/test/lint_run_dir_pause_marker.test.sh
```
Expected: FAIL — `lint_run_dir.sh` does not yet reject pause-marker case (it returns exit 0 even with pause present).

- [ ] **Step 3: Add the marker check to `lint_run_dir.sh`**

Find the existing `lint_run_dir.sh` rule that handles `completed` and add a
new check before its existing exit-0. Locate the line (in the existing script):

```bash
# Rules:
#   completed → init.json + fix_plan.json + iteration history with
#               history[-1].commitSha + wdio_raw.txt without "--- Failed Summary ---"
```

After the existing `completed` block's checks, before its `exit 0`, insert:

```bash
# Phase 3 hygiene: pause marker must not leak into committed spec.
if [[ "$OUTCOME" == "completed" || "$OUTCOME" == "push_error" ]]; then
  SPEC_REPO_PATH="$(jq -r '.specRepo' "$RUN_DIR/context/init.json")"
  SPEC_FILE_REL="$(jq -r '.specFile' "$RUN_DIR/context/init.json")"
  # specFile in init.json is relative to tests/wdio/specs/<specKind>/ — try a few common roots.
  for candidate in \
      "$SPEC_REPO_PATH/tests/wdio/specs/$SPEC_FILE_REL" \
      "$SPEC_REPO_PATH/tests/wdio/specs/regression/$SPEC_FILE_REL"; do
    if [[ -f "$candidate" ]]; then
      if grep -q "\[fsf-pause-begin\]" "$candidate"; then
        echo "ERROR: spec file still contains [fsf-pause-begin] marker: $candidate" >&2
        echo "Run: node \$SKILL_ROOT/scripts/lib/remove_pause.mjs --spec $candidate" >&2
        exit 1
      fi
      break
    fi
  done
fi
```

- [ ] **Step 4: Run the test to verify it passes**

Run:
```bash
bash .claude/skills/fix-batch/scripts/test/lint_run_dir_pause_marker.test.sh
```
Expected: `PASS: rejects completed when pause marker present`, `PASS: accepts completed when spec is clean`, `All tests passed.`

- [ ] **Step 5: Commit**

```bash
git add .claude/skills/fix-batch/scripts/lint_run_dir.sh \
        .claude/skills/fix-batch/scripts/test/lint_run_dir_pause_marker.test.sh
git commit -m "feat(fix-batch): block completed outcome when [fsf-pause] marker remains"
```

---

## Task 7: Update `SKILL.md` Phase 3 to use WDIO replay as default

**Files:**
- Modify: `.claude/skills/fix-script-failure/SKILL.md`

This is a doc-only change to the skill instructions the agent reads at runtime.
The agent already reads SKILL.md per iteration, so the change takes effect on
the next batch run. There are three edits:

1. Replace the **Browser Tool Detection** section (lines ~111–142) to put WDIO
   replay as default and playwright-cli as inspection.
2. Replace **Phase 3 step 2** (lines ~146–160 of the current file) with the
   WDIO-replay flow.
3. Add `phase3-wdio-replay.md` to the **References** table.

- [ ] **Step 1: Replace the "Browser Tool Detection" section**

Use the Edit tool. Find the existing block and replace.

`old_string` (existing — verbatim from current SKILL.md):

```
## Browser Tool Detection

For Phase 3 browser verification, always use **`playwright-cli` via CDP attachment** to the user's running Chrome session.

```bash
# Attach to the user's running Chrome via CDP (run this first)
playwright-cli attach --cdp=chrome
BROWSER_MODE=playwright
```

If attach fails, check that Chrome is running with `--remote-debugging-port=9222`. Escalate to the user if still failing.

**playwright-cli command reference:**

| Action | Command |
|--------|---------|
| Navigate to URL | `playwright-cli goto <url>` |
| Accessibility snapshot | `playwright-cli snapshot` |
| Take screenshot | `playwright-cli screenshot <path>` |
| Click element | `playwright-cli click '<selector>'` |
| Fill input | `playwright-cli fill '<selector>' '<value>'` |
| Run JavaScript | `playwright-cli eval '<js expression>'` |
| Machine-readable JS output | `playwright-cli --raw eval '<js expression>'` |
| Wait for selector | `playwright-cli eval 'async () => { const el = await page.waitForSelector("<sel>", {timeout:10000}); return !!el; }'` |
| Read page text | `playwright-cli eval '() => document.body.innerText'` |
| Check visibility | `playwright-cli --raw eval '() => !!document.querySelector("<sel>")'` |

> **All reference files below use `playwright-cli` commands as the primary syntax.**
```

`new_string`:

```
## Browser Verification Strategy

For Phase 3, the **default flow is WDIO replay with a debug pause** — see
`references/phase3-wdio-replay.md`. WDIO drives the spec to its failing step
using the real page-objects; the agent attaches `playwright-cli` to WDIO's
Chrome via CDP for inspection.

**Fallback: manual playwright-cli stepping** — only when WDIO replay can't
reach the failing step (broken login, service down, env-cred missing). See
`references/phase3a-login.md`, `phase3b-navigation.md`,
`phase3c-report-step-actions.md`.

**playwright-cli inspection-command reference (used in both default and fallback):**

| Action | Command |
|--------|---------|
| Attach to WDIO Chrome | `playwright-cli attach --cdp=$(bash $SKILL_ROOT/scripts/lib/find_chrome_cdp.sh)` |
| Accessibility snapshot | `playwright-cli snapshot` |
| Take screenshot | `playwright-cli screenshot <path>` |
| Run JavaScript | `playwright-cli eval '<js expression>'` |
| Machine-readable JS output | `playwright-cli --raw eval '<js expression>'` |
| Read page text | `playwright-cli eval '() => document.body.innerText'` |
| Check visibility | `playwright-cli --raw eval '() => !!document.querySelector("<sel>")'` |

For commands that need to mutate the page (click/fill/goto), see `references/phase4-playwright-snippets.md`. Mutation is rarely needed in Phase 3 — WDIO has already driven the page to the failing state.
```

- [ ] **Step 2: Replace Phase 3 step 2 with the WDIO-replay flow**

`old_string` (existing — verbatim):

```
2. **Open browser and navigate to the failing UI state by following the steps defined in failed spec file:**
   - Read `references/credentials-lookup.md` → look up login credentials
   - Read `references/phase3a-login.md` → log in
   - Read `references/phase3b-navigation.md` → navigate to dashboard/dossier/report
   - Read `references/phase3c-report-step-actions.md` → execute prerequisite steps up to the failing one
   - Read `references/phase3-alt-api-setup.md` → call API if needed
   - Read `references/phase4-playwright-snippets.md` → for other UI manipulations

3. Observe actual UI state at the point of failure:
   ```bash
   playwright-cli screenshot /tmp/fix-evidence.png
   playwright-cli snapshot
   playwright-cli --raw eval '<js expression to inspect specific element>'
   ```
```

`new_string`:

```
2. **Drive the failing UI state via WDIO replay (default):**

   Read `references/phase3-wdio-replay.md` for the full procedure. The agent runs:

   ```bash
   # 2a. Inject pause above the failing line (locator-snippet from fix_plan.json)
   node "$SKILL_ROOT/scripts/lib/inject_pause.mjs" \
     --spec "$SPEC_REPO/tests/wdio/specs/$SPEC_FILE" \
     --locator-snippet "$LOCATOR_SNIPPET"

   # 2b. Run WDIO in background
   LOG="$RUN_DIR/context/wdio_pause.log"
   ( cd "$SPEC_REPO/tests/wdio" && \
     RETRY=0 npx wdio run ./wdio.conf.ts \
       --specKind regression --tcList="$TC_ID" --baseUrl="$BASE_URL" \
       > "$LOG" 2>&1 & )

   # 2c. Poll for pause marker (~5 min budget)
   for i in $(seq 1 30); do
     sleep 10
     grep -q "\[fsf-pause\] reached" "$LOG" && break
   done
   grep -q "\[fsf-pause\] reached" "$LOG" || \
     { echo "WDIO failed to reach pause"; exit 1; }

   # 2d. Discover Chrome CDP and attach
   playwright-cli attach --cdp="$(bash "$SKILL_ROOT/scripts/lib/find_chrome_cdp.sh")"
   ```

   **Fallback path (rare):** if WDIO replay cannot reach the failing step
   (login broken / service down / env-cred missing), follow the legacy manual
   stepping references — `phase3a-login.md`, `phase3b-navigation.md`,
   `phase3c-report-step-actions.md`, `phase3-alt-api-setup.md`. Do not attempt
   to extend `phase3c-report-step-actions.md` with new mappings; it is
   deprecated in favor of WDIO replay.

3. Observe actual UI state at the pause:
   ```bash
   playwright-cli screenshot "$RUN_DIR/context/at_pause.png"
   playwright-cli snapshot
   playwright-cli --raw eval '<js expression to inspect specific element>'
   ```

   For multi-step diagnosis (TRACE pattern, release-flag checkpoints), see
   `references/phase3-wdio-replay.md` § "Two other diagnostic patterns".
```

- [ ] **Step 3: Add `phase3-wdio-replay.md` to the References table**

Find the References table near the end of SKILL.md.

`old_string`:

```
| Browser detection | `SKILL.md` → Browser Tool Detection section above |
| Phase 3 login | `references/phase3a-login.md` |
```

`new_string`:

```
| Browser strategy | `SKILL.md` → Browser Verification Strategy section above |
| Phase 3 default | `references/phase3-wdio-replay.md` |
| Phase 3 login (fallback) | `references/phase3a-login.md` |
```

Then update the next two lines:

`old_string`:

```
| Phase 3 navigation | `references/phase3b-navigation.md` |
| Phase 3 steps | `references/phase3c-report-step-actions.md` |
```

`new_string`:

```
| Phase 3 navigation (fallback) | `references/phase3b-navigation.md` |
| Phase 3 steps (deprecated) | `references/phase3c-report-step-actions.md` |
```

- [ ] **Step 4: Verify the diff is clean**

Run:
```bash
git diff .claude/skills/fix-script-failure/SKILL.md | head -200
```
Expected: only the three sections above changed; no other edits.

- [ ] **Step 5: Add a Phase 3 cleanup hook**

In SKILL.md, find the existing **Phase 3 — Browser Verify + Apply Fix** end (just
before "## Phase 4 — Verify + Push"). Add a new step at the end of Phase 3's
numbered list:

`old_string` (existing — verbatim from current SKILL.md):

```
11. Call `phase4.sh`:
    ```bash
    bash scripts/phase4.sh "$RUN_DIR"
    ```
```

`new_string`:

```
11. **Cleanup before Phase 4:**

    ```bash
    # Remove the pause markers (idempotent; required before commit).
    node "$SKILL_ROOT/scripts/lib/remove_pause.mjs" \
      --spec "$SPEC_REPO/tests/wdio/specs/$SPEC_FILE"
    # Stop the paused WDIO process and chromedriver.
    bash "$SKILL_ROOT/scripts/lib/kill_wdio.sh" "$TC_ID"
    ```

    The `lint_run_dir.sh` guard rejects `outcome=completed` if the pause marker
    leaked through — treat that as a real bug, not a thing to wave away.

12. Call `phase4.sh`:
    ```bash
    bash scripts/phase4.sh "$RUN_DIR"
    ```
```

- [ ] **Step 6: Commit**

```bash
git add .claude/skills/fix-script-failure/SKILL.md
git commit -m "docs(fix-script-failure): SKILL.md Phase 3 uses WDIO replay as default"
```

---

## Task 8: Add deprecation banners to legacy reference docs

**Files:**
- Modify: `.claude/skills/fix-script-failure/references/phase3a-login.md`
- Modify: `.claude/skills/fix-script-failure/references/phase3b-navigation.md`
- Modify: `.claude/skills/fix-script-failure/references/phase3c-report-step-actions.md`

Each file gets a deprecation banner at the top so any reader knows the default
path moved.

- [ ] **Step 1: Edit `phase3a-login.md`**

Use Edit. Find the first heading and insert a banner before it.

`old_string`:

```
# Phase 3a — Login Interaction Patterns

Uses `playwright-cli` attached to the user's running Chrome via CDP. Attach first:
```

`new_string`:

```
# Phase 3a — Login Interaction Patterns

> **FALLBACK ONLY.** Default Phase 3 uses WDIO replay (see `phase3-wdio-replay.md`).
> Use this only when WDIO replay can't even reach login (LOGIN_ERROR or env-cred missing).

Uses `playwright-cli` attached to the user's running Chrome via CDP. Attach first:
```

- [ ] **Step 2: Edit `phase3b-navigation.md`**

`old_string`:

```
# Phase 3b — Navigation Patterns

Uses `playwright-cli` attached to the user's running Chrome via CDP.
```

`new_string`:

```
# Phase 3b — Navigation Patterns

> **FALLBACK ONLY.** Default Phase 3 uses WDIO replay (see `phase3-wdio-replay.md`).
> Use this only when manual navigation is required (WDIO replay setup failed).

Uses `playwright-cli` attached to the user's running Chrome via CDP.
```

- [ ] **Step 3: Edit `phase3c-report-step-actions.md`**

`old_string`:

```
# Phase 3c — Report Step → Browser Action Mapping

Execute steps **in order from the spec**, stopping just before the failing step.

Uses `playwright-cli` attached to the user's running Chrome via CDP.
```

`new_string`:

```
# Phase 3c — Report Step → Browser Action Mapping

> **DEPRECATED.** Default Phase 3 uses WDIO replay (see `phase3-wdio-replay.md`),
> which uses the actual page-objects from the spec — no mapping table needed.
> This file is kept for the fallback path only. **Do not add new mapping rows** —
> they rot every time a page-object is refactored.

Execute steps **in order from the spec**, stopping just before the failing step.

Uses `playwright-cli` attached to the user's running Chrome via CDP.
```

- [ ] **Step 4: Verify the diffs**

Run:
```bash
git diff .claude/skills/fix-script-failure/references/phase3a-login.md
git diff .claude/skills/fix-script-failure/references/phase3b-navigation.md
git diff .claude/skills/fix-script-failure/references/phase3c-report-step-actions.md
```
Expected: only the banner additions; no other edits.

- [ ] **Step 5: Commit**

```bash
git add .claude/skills/fix-script-failure/references/phase3a-login.md \
        .claude/skills/fix-script-failure/references/phase3b-navigation.md \
        .claude/skills/fix-script-failure/references/phase3c-report-step-actions.md
git commit -m "docs(fix-script-failure): mark phase3a/b/c references as fallback/deprecated"
```

---

## Task 9: End-to-end smoke test on a known failing TC

**Files:**
- (none created/modified — verification only)

Validate the new flow against a TC where we already know the right fix. Pick a
TC from a recent ci-batch-report whose spec was repaired during this session
(e.g. `TC85322` in `fix/batch-20260507`) — ideally on a NEW branch so the smoke
run doesn't pollute the existing fix branch.

- [ ] **Step 1: Pick a smoke TC and create a clean test branch**

```bash
SPEC_REPO="/Users/xuyin/Documents/Repository/web-dossier"
git -C "$SPEC_REPO" fetch origin
git -C "$SPEC_REPO" checkout -b smoke/fsf-wdio-replay-test origin/m2021
```

- [ ] **Step 2: Run `inject_pause.mjs` against the spec**

```bash
node .claude/skills/fix-script-failure/scripts/lib/inject_pause.mjs \
  --spec "$SPEC_REPO/tests/wdio/specs/regression/reportEditor/ReportEditor_sort.spec.js" \
  --locator-snippet "getGridCellChildSpanByPos(4, 3, '\$88,938')"
```
Expected: exit 0; the spec file now has a `[fsf-pause-begin]` block above the
target line.

- [ ] **Step 3: Run WDIO with the pause**

```bash
LOG="/tmp/fsf-smoke-wdio.log"
( cd "$SPEC_REPO/tests/wdio" && \
  RETRY=0 npx wdio run ./wdio.conf.ts \
    --specKind regression --tcList=TC85322 \
    --baseUrl="https://mci-pq2sm-dev.hypernow.microstrategy.com/MicroStrategyLibrary/" \
    > "$LOG" 2>&1 & )

for i in $(seq 1 30); do
  sleep 10
  grep -q "\[fsf-pause\] reached" "$LOG" && break
done
grep -q "\[fsf-pause\] reached" "$LOG" || { echo "FAIL: pause not reached"; exit 1; }
```
Expected: WDIO reaches the pause within 5 minutes; log contains `[fsf-pause] reached`.

- [ ] **Step 4: Discover CDP and attach**

```bash
CDP_URL="$(bash .claude/skills/fix-script-failure/scripts/lib/find_chrome_cdp.sh)"
echo "CDP: $CDP_URL"
playwright-cli attach --cdp="$CDP_URL"
playwright-cli screenshot /tmp/fsf-smoke-at-pause.png
```
Expected: CDP URL printed (e.g. `http://localhost:54321`); attach succeeds;
screenshot file saved.

- [ ] **Step 5: Remove pause and stop WDIO**

```bash
node .claude/skills/fix-script-failure/scripts/lib/remove_pause.mjs \
  --spec "$SPEC_REPO/tests/wdio/specs/regression/reportEditor/ReportEditor_sort.spec.js"

bash .claude/skills/fix-script-failure/scripts/lib/kill_wdio.sh TC85322
```
Expected: spec file no longer contains `fsf-pause`; no WDIO/chromedriver
processes left.

- [ ] **Step 6: Verify lint guard rejects a leftover marker**

Re-inject (so the marker is back), then run the lint guard with `--outcome
completed`:

```bash
node .claude/skills/fix-script-failure/scripts/lib/inject_pause.mjs \
  --spec "$SPEC_REPO/tests/wdio/specs/regression/reportEditor/ReportEditor_sort.spec.js" \
  --locator-snippet "getGridCellChildSpanByPos(4, 3, '\$88,938')"

# Build a minimal RUN_DIR for the lint guard
RUN="$(mktemp -d)/run"
mkdir -p "$RUN/context"
cat > "$RUN/context/init.json" <<JSON
{
  "tcId": "TC85322",
  "specFile": "regression/reportEditor/ReportEditor_sort.spec.js",
  "specRepo": "$SPEC_REPO",
  "branch": "smoke/fsf-wdio-replay-test"
}
JSON
echo '{"history":[{"commitSha":"deadbeef"}]}' > "$RUN/context/iteration.json"
echo '{"errorType":"value_drift"}' > "$RUN/context/fix_plan.json"
echo "TC85322: passed." > "$RUN/context/wdio_raw.txt"

bash .claude/skills/fix-batch/scripts/lint_run_dir.sh "$RUN" --outcome completed
```
Expected: exit 1 with `ERROR: spec file still contains [fsf-pause-begin] marker`.

- [ ] **Step 7: Clean up and verify guard passes when marker is removed**

```bash
node .claude/skills/fix-script-failure/scripts/lib/remove_pause.mjs \
  --spec "$SPEC_REPO/tests/wdio/specs/regression/reportEditor/ReportEditor_sort.spec.js"

bash .claude/skills/fix-batch/scripts/lint_run_dir.sh "$RUN" --outcome completed
```
Expected: exit 0.

- [ ] **Step 8: Reset the smoke branch**

```bash
git -C "$SPEC_REPO" checkout m2021
git -C "$SPEC_REPO" branch -D smoke/fsf-wdio-replay-test
```

- [ ] **Step 9: Document smoke result in commit**

If everything above passed:

```bash
git -C "$(pwd)" commit --allow-empty -m "chore(fix-script-failure): WDIO-replay smoke test passed on TC85322"
```

This empty commit is just a marker so we know the smoke ran clean against a real
spec. (Skip this step if you'd rather not have an empty commit.)

---

## Self-Review Checklist

After implementing all tasks, the implementer should verify:

1. **Spec coverage** — every section of the proposal review (the user's
   suggestion) maps to at least one task:
   - "replay the wdio script in non-headless mode" → Tasks 1, 7 (default flow)
   - "pause around the failed steps" → Tasks 1, 2, 7 (inject_pause)
   - "manually inspect the actual result" → Task 1 (procedure), Task 4 (CDP discovery)
   - "apply the fix" → Task 7 (Phase 3 step 6 of new flow)
   - Cleanup hygiene → Tasks 3, 5, 6, 7-step-5

2. **Placeholder scan** — search this plan for any `TODO`, `TBD`, `fill in`,
   `similar to`. None should remain.

3. **Type/path consistency** —
   - Helper scripts live under `.claude/skills/fix-script-failure/scripts/lib/`.
   - Tests live under `.claude/skills/fix-script-failure/scripts/test/`.
   - Lint test for fix-batch is under `.claude/skills/fix-batch/scripts/test/`.
   - Marker strings: always `[fsf-pause-begin]` and `[fsf-pause-end]` — both
     consistent across tasks.
   - Marker console string: `[fsf-pause] reached` — consistent in `inject_pause.mjs`,
     `phase3-wdio-replay.md`, and `SKILL.md` Phase 3 step 2.
   - Pause sleep duration: `3600000` ms (1 hour) — consistent.

4. **Tests run from correct cwd** — Vitest tests use `import.meta.dirname` for
   path resolution; bash tests use `dirname "$0"`. Neither depends on cwd.

5. **No interactive prompts in scripts** — all helper scripts run unattended.
   Confirmation prompts (`CONFIRM_SPEC_CHANGE`, etc.) are only at the SKILL.md
   level, where the agent issues the signal, not inside helper scripts.

---

## Execution Handoff

Plan complete and saved to `plans/2026-05-08-fix-script-failure-wdio-replay.md`. Two execution options:

**1. Subagent-Driven (recommended)** — I dispatch a fresh subagent per task, review between tasks, fast iteration.

**2. Inline Execution** — Execute tasks in this session using executing-plans, batch execution with checkpoints.

**Which approach?**
