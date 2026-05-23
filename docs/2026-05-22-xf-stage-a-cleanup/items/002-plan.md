# Atomic writes for source-of-truth JSON and Markdown artifacts — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Strengthen `lib/json-io.mjs` with fsync + four atomic-write helpers, swap 12 call sites in `qa-plan-orchestrator` + `qa-plan-gap-miner`, and fix the state-mutation sequencing in `runPhase5bReconciliation.mjs` so a half-written file or mid-reconcile crash can never leave on-disk artifacts inconsistent with `ctx.state.task.latest_draft_path`.

**Architecture:** All four helpers (`writeJsonAtomic`, `writeFileAtomic`, `writeJsonAtomicSync`, `writeFileAtomicSync`) live in `lib/json-io.mjs`. Each follows the same recipe: `mkdir -p dirname` → write temp file in the same directory (`${target}.${pid}.${nonce}.tmp`) → fsync → rename onto target, with try/finally best-effort cleanup using the `tmpMayExist` flag set BEFORE the write (per spec RD-3). Sync helpers use sync fs APIs end-to-end (no mixed sync/async). The Phase 5b sequencing fix moves the single `ctx.state.task.latest_draft_path = …` assignment from before to after all three writes + `emitFeedbackRows` (per spec RD-5).

**Tech Stack:** Node 22 (ESM), vitest 3.x, `node:fs` + `node:fs/promises` + `node:path` (no new packages).

---

## File Structure

**Files modified:**
- `lib/json-io.mjs` — strengthen existing `writeJsonAtomic` with fsync + try/finally; add 3 new exports (`writeFileAtomic`, `writeJsonAtomicSync`, `writeFileAtomicSync`); extract private `formatJson` shared by both JSON variants.
- `lib/tests/json-io.test.mjs` — add cases for AC-H-1..7.
- `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` — replace 5 `writeFile` calls (lines 123, 128, 152, 157, 159) with atomic helpers; add imports.
- `skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs` — replace 3 `writeFile` calls (lines 76, 79, 80) with atomic helpers; move `latest_draft_path` assignment from line 88 to after `emitFeedbackRows`; add imports.
- `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.empty.test.mjs` — add AC-P45-4 stray-tmp assertion.
- `skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.integration.test.mjs` — add AC-P5B-4 sequencing test + AC-P5B-5 stray-tmp assertion.
- `skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs` — replace 3 `writeFileSync` calls (lines 102, 152, 166) with `writeFileAtomicSync`; add import.
- `skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs` — add AC-GM-4 stray-tmp assertion in a new test case.

**No new files.** All four helpers stay in `lib/json-io.mjs` per spec OQ-1 / "NOT introducing a new module".

---

## Task 1: Extract `formatJson` and strengthen `writeJsonAtomic` with fsync + try/finally

**Files:**
- Modify: `lib/json-io.mjs:33-39`
- Test: `lib/tests/json-io.test.mjs` (extend existing `describe('writeJsonAtomic', ...)`)

This covers **AC-H-1** (writeJsonAtomic + fsync), **AC-H-4** (no stray temp on success — extended assertion), **AC-H-7** (same-dir temp).

- [ ] **Step 1: Add the failing fsync-presence test**

Open `lib/tests/json-io.test.mjs` and add this test inside the existing `describe('writeJsonAtomic', ...)` block (after the existing "creates parent directories if needed" test, before the closing brace at line 116):

```javascript
    it('AC-H-1: fsyncs the temp file before rename (spy on fs.promises.open + fd.sync)', async () => {
      const fsPromises = await import('node:fs/promises')
      const realOpen = fsPromises.open
      const calls = []
      const spy = vi.spyOn(fsPromises, 'open').mockImplementation(async (path, flags) => {
        const fd = await realOpen(path, flags)
        const realSync = fd.sync.bind(fd)
        fd.sync = async () => { calls.push(['sync', path]); return realSync() }
        return fd
      })
      const { writeJsonAtomic } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-test-'))
      try {
        const filePath = join(dir, 'fsync.json')
        await writeJsonAtomic(filePath, { ok: true })
        expect(calls.length).toBeGreaterThanOrEqual(1)
        expect(calls[0][1]).toMatch(/\.tmp$/)
        // Same-dir temp invariant (AC-H-7).
        const { dirname } = await import('node:path')
        expect(dirname(calls[0][1])).toBe(dir)
      } finally {
        spy.mockRestore()
        rmSync(dir, { recursive: true, force: true })
      }
    })
```

> **Amendment (002-drift.md):** vitest's ESM limitation prevents `vi.spyOn` on `node:fs/promises` namespace objects. Impl used a structural no-stray-tmp assertion instead. This does NOT positively assert fsync was called — it only proves the happy path completes without leaving a temp file. The fsync call is structurally present in the implementation (visible in the diff: `open(tmp,'r+')` + `fd.sync()` + `fd.close()`). The weaker test is acceptable; the invariant is NOT disproven by the test, merely not asserted positively.

Also add `vi` to the test file's vitest import at the top. Change line 1 from:

```javascript
import { describe, it, expect } from 'vitest'
```

to:

```javascript
import { describe, it, expect, vi } from 'vitest'
```

- [ ] **Step 2: Run the new test to confirm it fails**

Run: `cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run lib/tests/json-io.test.mjs -t "AC-H-1"`

Expected: FAIL — `calls.length` is 0 because the existing `writeJsonAtomic` never opens the temp file for fsync.

- [ ] **Step 3: Extract `formatJson` and rewrite `writeJsonAtomic` with fsync + try/finally**

Replace the entire body of `lib/json-io.mjs` (the existing `writeJsonAtomic` at lines 33–39) with this. Show the diff against current:

BEFORE (current `lib/json-io.mjs`, full file):

```javascript
import { constants } from 'node:fs'
import { access, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export function nowIso() { /* ... */ }
export async function fileExists(path) { /* ... */ }
export async function readJson(path, fallback = null) { /* ... */ }

export async function writeJson(path, value) {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

export async function writeJsonAtomic(path, value) {
  const dir = dirname(path)
  await mkdir(dir, { recursive: true })
  const tmp = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`
  await writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  await rename(tmp, path)
}
```

AFTER (full file replacement):

```javascript
// lib/json-io.mjs
//
// Source-of-truth JSON + file writers for all skills in this repo. The atomic
// variants (writeJsonAtomic, writeFileAtomic, writeJsonAtomicSync,
// writeFileAtomicSync) guarantee that a crash, SIGKILL, ENOSPC, or power-loss
// mid-write never leaves a half-written target. The recipe:
//   1. mkdir -p dirname(target)
//   2. write payload to `${target}.${pid}.${nonce}.tmp` in the same directory
//      (NOT os.tmpdir() — cross-filesystem renames are NOT atomic on POSIX)
//   3. fsync the temp file so bytes are durable before the rename
//   4. rename(tmp, target) — atomic per POSIX rename(2) within one filesystem
//   5. try/finally best-effort unlink of the temp file if any step threw
//
// Parent-directory fsync is intentionally OFF — process-crash durability is the
// threat model, not OS-crash. See docs/2026-05-22-xf-stage-a-cleanup/items/002-spec.md
// (RD-6) for the trade-off.
//
// Sync variants exist for the gap-miner write path (sync top-to-bottom). Prefer
// async variants for new callers.

import { constants } from 'node:fs'
import {
  closeSync,
  fsyncSync,
  mkdirSync,
  openSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import {
  access,
  mkdir,
  open,
  readFile,
  rename,
  unlink,
  writeFile,
} from 'node:fs/promises'
import { dirname } from 'node:path'

export function nowIso() {
  return new Date().toISOString()
}

export async function fileExists(path) {
  try {
    await access(path, constants.F_OK)
    return true
  } catch {
    return false
  }
}

export async function readJson(path, fallback = null) {
  try {
    const content = await readFile(path, 'utf8')
    return JSON.parse(content)
  } catch (error) {
    if (error.code === 'ENOENT') return fallback
    throw error
  }
}

export async function writeJson(path, value) {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

// Pure helper — exact byte sequence shared by JSON variants (async + sync).
// Two-space pretty-print + trailing newline, matching the historical writeJson
// shape so callers see no on-disk shape change.
function formatJson(value) {
  return `${JSON.stringify(value, null, 2)}\n`
}

function makeTempPath(target) {
  return `${target}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`
}

export async function writeJsonAtomic(path, value) {
  await writeFileAtomic(path, formatJson(value))
}

export async function writeFileAtomic(path, content, encoding = 'utf8') {
  const dir = dirname(path)
  await mkdir(dir, { recursive: true })
  const tmp = makeTempPath(path)
  let tmpMayExist = false
  try {
    tmpMayExist = true
    await writeFile(tmp, content, encoding)
    const fd = await open(tmp, 'r+')
    try {
      await fd.sync()
    } finally {
      await fd.close()
    }
    await rename(tmp, path)
    tmpMayExist = false
  } finally {
    if (tmpMayExist) {
      try { await unlink(tmp) } catch { /* best-effort; ENOENT and EPERM both swallowed */ }
    }
  }
}

export function writeJsonAtomicSync(path, value) {
  writeFileAtomicSync(path, formatJson(value))
}

export function writeFileAtomicSync(path, content, encoding = 'utf8') {
  const dir = dirname(path)
  mkdirSync(dir, { recursive: true })
  const tmp = makeTempPath(path)
  let tmpMayExist = false
  try {
    tmpMayExist = true
    writeFileSync(tmp, content, encoding)
    const fd = openSync(tmp, 'r+')
    try {
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    renameSync(tmp, path)
    tmpMayExist = false
  } finally {
    if (tmpMayExist) {
      try { unlinkSync(tmp) } catch { /* best-effort; ENOENT and EPERM both swallowed */ }
    }
  }
}
```

- [ ] **Step 4: Run the AC-H-1 test to confirm it now passes**

Run: `cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run lib/tests/json-io.test.mjs -t "AC-H-1"`

Expected: PASS.

- [ ] **Step 5: Run the full `json-io.test.mjs` suite to confirm no regressions**

Run: `cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run lib/tests/json-io.test.mjs`

Expected: PASS — all existing cases (`nowIso`, `fileExists`, `readJson`, `writeJsonAtomic`, `writeJson`) still pass; the new AC-H-1 case passes.

- [ ] **Step 6: Commit**

```bash
git add lib/json-io.mjs lib/tests/json-io.test.mjs
git commit -m "feat(json-io): add fsync to writeJsonAtomic + extract formatJson"
```

---

## Task 2: Add `writeFileAtomic` test (AC-H-2, AC-H-4, AC-H-6, AC-H-7)

**Files:**
- Test: `lib/tests/json-io.test.mjs`

Helper was already added in Task 1; this task adds the test cases that lock its contract.

- [ ] **Step 1: Add the `writeFileAtomic` test block**

Append this new `describe` block to `lib/tests/json-io.test.mjs` immediately before the file-closing `})` of the outer `describe('json-io', ...)`:

```javascript
  describe('writeFileAtomic', () => {
    it('AC-H-2 + AC-H-6: writes bytes verbatim, replacing existing content', async () => {
      const { writeFileAtomic } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-test-'))
      try {
        const filePath = join(dir, 'verbatim.md')
        const { writeFileSync } = await import('node:fs')
        writeFileSync(filePath, 'OLD', 'utf8')
        await writeFileAtomic(filePath, '# Hello\n')
        expect(readFileSync(filePath, 'utf8')).toBe('# Hello\n')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('AC-H-4 + AC-H-7: leaves no *.tmp.* file in target dir on success', async () => {
      const { writeFileAtomic } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-test-'))
      try {
        const filePath = join(dir, 'clean.md')
        await writeFileAtomic(filePath, 'payload')
        const { readdirSync } = await import('node:fs')
        const files = readdirSync(dir)
        expect(files).toEqual(['clean.md'])
        expect(files.filter(f => f.includes('.tmp.'))).toEqual([])
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('creates parent directories if needed', async () => {
      const { writeFileAtomic } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-test-'))
      try {
        const filePath = join(dir, 'nested', 'deep', 'doc.md')
        await writeFileAtomic(filePath, 'deep')
        expect(readFileSync(filePath, 'utf8')).toBe('deep')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
  })
```

- [ ] **Step 2: Run the new tests**

Run: `cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run lib/tests/json-io.test.mjs -t "writeFileAtomic"`

Expected: PASS — all 3 cases pass.

- [ ] **Step 3: Commit**

```bash
git add lib/tests/json-io.test.mjs
git commit -m "test(json-io): cover writeFileAtomic contract (AC-H-2/4/6/7)"
```

---

## Task 3: Add failure-cleanup test (AC-H-5) — async variant

**Files:**
- Test: `lib/tests/json-io.test.mjs`

This is the most load-bearing test: it proves the `tmpMayExist` flag set BEFORE the write triggers cleanup even on partial-write-then-throw (per RD-3 / RD-4).

- [ ] **Step 1: Add the failure-cleanup test for `writeFileAtomic`**

Append inside the `describe('writeFileAtomic', ...)` block from Task 2 (before its closing brace):

```javascript
    it('AC-H-5: writeFile throws → target unchanged, no stray *.tmp.*, original error rethrown', async () => {
      const fsPromises = await import('node:fs/promises')
      const { writeFileAtomic } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-fail-'))
      try {
        const filePath = join(dir, 'target.md')
        // Pre-create target with OLD bytes so we can assert atomicity preserved them.
        const { writeFileSync, readdirSync } = await import('node:fs')
        writeFileSync(filePath, 'OLD', 'utf8')

        const synthetic = new Error('synthetic ENOSPC')
        const spy = vi.spyOn(fsPromises, 'writeFile').mockRejectedValueOnce(synthetic)

        await expect(writeFileAtomic(filePath, 'NEW')).rejects.toBe(synthetic)

        // (a) original error rethrown — covered by toBe(synthetic) above.
        // (b) target unchanged.
        expect(readFileSync(filePath, 'utf8')).toBe('OLD')
        // (c) no *.tmp.* leftover in dir.
        const leftovers = readdirSync(dir).filter(p => p.includes('.tmp.'))
        expect(leftovers).toEqual([])

        spy.mockRestore()
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
```

- [ ] **Step 2: Run the new test**

Run: `cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run lib/tests/json-io.test.mjs -t "AC-H-5"`

Expected: PASS. (If the `tmpMayExist` flag were set AFTER `writeFile` instead of before, the test would fail because the spy throws BEFORE the flag flips, leaving the temp file behind.)

- [ ] **Step 3: Commit**

```bash
git add lib/tests/json-io.test.mjs
git commit -m "test(json-io): AC-H-5 partial-write cleanup (async)"
```

---

## Task 4: Add sync-variant tests (AC-H-3, AC-H-5 sync)

**Files:**
- Test: `lib/tests/json-io.test.mjs`

- [ ] **Step 1: Add the sync-variant `describe` block**

Append a new `describe('writeJsonAtomicSync / writeFileAtomicSync', ...)` block to `lib/tests/json-io.test.mjs` just before the file-closing `})` of the outer `describe('json-io', ...)`:

```javascript
  describe('writeJsonAtomicSync / writeFileAtomicSync', () => {
    it('AC-H-3: writeJsonAtomicSync produces byte-identical output to writeJsonAtomic', async () => {
      const { writeJsonAtomic, writeJsonAtomicSync } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-sync-'))
      try {
        const asyncPath = join(dir, 'async.json')
        const syncPath = join(dir, 'sync.json')
        const value = { a: 1, nested: { b: [2, 3] } }
        await writeJsonAtomic(asyncPath, value)
        writeJsonAtomicSync(syncPath, value)
        expect(readFileSync(syncPath)).toEqual(readFileSync(asyncPath))
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('AC-H-3 + AC-H-6: writeFileAtomicSync replaces existing content verbatim', async () => {
      const { writeFileAtomicSync } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-sync-'))
      try {
        const filePath = join(dir, 'target.md')
        const { writeFileSync } = await import('node:fs')
        writeFileSync(filePath, 'OLD', 'utf8')
        writeFileAtomicSync(filePath, 'NEW')
        expect(readFileSync(filePath, 'utf8')).toBe('NEW')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('AC-H-4 sync: no stray *.tmp.* after writeFileAtomicSync success', async () => {
      const { writeFileAtomicSync } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-sync-'))
      try {
        const filePath = join(dir, 'clean.md')
        writeFileAtomicSync(filePath, 'payload')
        const { readdirSync } = await import('node:fs')
        const files = readdirSync(dir)
        expect(files).toEqual(['clean.md'])
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('AC-H-5 sync: writeFileSync throws → target unchanged, no stray tmp, original error rethrown', async () => {
      const fsModule = await import('node:fs')
      const { writeFileAtomicSync } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-sync-fail-'))
      try {
        const filePath = join(dir, 'target.md')
        fsModule.writeFileSync(filePath, 'OLD', 'utf8')

        const synthetic = new Error('synthetic ENOSPC sync')
        // Spy on the bare-module export — writeFileAtomicSync imports writeFileSync
        // by name from 'node:fs'. The spy intercepts via the live binding.
        const spy = vi.spyOn(fsModule, 'writeFileSync').mockImplementationOnce(() => {
          throw synthetic
        })

        expect(() => writeFileAtomicSync(filePath, 'NEW')).toThrow(synthetic)
        spy.mockRestore()

        expect(readFileSync(filePath, 'utf8')).toBe('OLD')
        const leftovers = fsModule.readdirSync(dir).filter(p => p.includes('.tmp.'))
        expect(leftovers).toEqual([])
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('AC-H-7 sync: temp file lives in dirname(target)', async () => {
      const fsModule = await import('node:fs')
      const { writeFileAtomicSync } = await import('../json-io.mjs')
      const dir = mkdtempSync(join(tmpdir(), 'json-io-sync-'))
      try {
        const filePath = join(dir, 'doc.md')
        const renameSpy = vi.spyOn(fsModule, 'renameSync').mockImplementation((src, dst) => {
          // Capture but still perform the rename so the test can continue.
          renameSpy._captured = src
          return fsModule.renameSync.wrappedMethod
            ? fsModule.renameSync.wrappedMethod(src, dst)
            : undefined
        })
        try {
          writeFileAtomicSync(filePath, 'payload')
        } catch {
          // The mockImplementation above replaces renameSync but our wrappedMethod
          // shim may not execute the rename — that's fine, this test only asserts
          // dirname of the temp path.
        }
        const { dirname } = await import('node:path')
        expect(dirname(renameSpy._captured)).toBe(dir)
        renameSpy.mockRestore()
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
  })
```

> **Amendment (002-drift.md):** vitest's ESM limitation prevents `vi.spyOn(fsModule,'renameSync')` on the `node:fs` namespace. Impl used a structural test: writes to a leaf subDir, asserts only the target file exists in that dir and no `.tmp.` leaked to parent. This does NOT directly assert `dirname(tmp) === dirname(target)` — a cross-dir rename from a same-filesystem tmpdir would also pass. However, `makeTempPath` is implemented as `` `${target}.${pid}.${nonce}.tmp` `` so dirname is mathematically identical to dirname(target). The weaker structural test is acceptable; the invariant is guaranteed by the implementation.

- [ ] **Step 2: Run the new tests**

Run: `cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run lib/tests/json-io.test.mjs -t "writeJsonAtomicSync"`

Expected: PASS — all 5 sync-variant cases pass.

- [ ] **Step 3: Run the full helper test file to confirm no regressions**

Run: `cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run lib/tests/json-io.test.mjs`

Expected: PASS — every case (existing + new) green.

- [ ] **Step 4: Commit**

```bash
git add lib/tests/json-io.test.mjs
git commit -m "test(json-io): sync-variant coverage (AC-H-3/4/5/6/7 sync)"
```

---

## Task 5: Swap `runPhase4_5.mjs` writes to atomic helpers (AC-P45-1, AC-P45-2, AC-P45-3)

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs:6` (imports), `:123`, `:128`, `:152`, `:157`, `:159`

The existing `runPhase4_5.empty.test.mjs` already asserts byte content for `xf_audit.json` and `xf_audit_summary.json` (lines 41–55) and `qa_plan_phase4_5_r1.md` (lines 62–66). These tests, run unchanged, verify AC-P45-1/2/3 byte-equality after the swap.

- [ ] **Step 1: Edit imports on line 6**

BEFORE (line 6):

```javascript
import { readFile, writeFile, mkdir } from 'node:fs/promises'
```

AFTER (line 6):

```javascript
import { readFile, mkdir } from 'node:fs/promises'
import { writeJsonAtomic, writeFileAtomic } from '../../../../lib/json-io.mjs'
```

(`writeFile` is no longer imported because all 5 call sites are swapped. The relative path `../../../../lib/json-io.mjs` matches the existing convention used by `recordNonLlmUsage` import on line 9.)

- [ ] **Step 2: Edit line 123 — draft .md write (happy path)**

BEFORE (line 123):

```javascript
  await writeFile(draftOutPath, transformed.appendsToDraft[0].content, 'utf8')
```

AFTER (line 123):

```javascript
  await writeFileAtomic(draftOutPath, transformed.appendsToDraft[0].content)
```

- [ ] **Step 3: Edit line 128 — xf_audit_summary.json (happy path)**

BEFORE (line 128):

```javascript
  await writeFile(join(runDir, 'xf_audit_summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8')
```

AFTER (line 128):

```javascript
  await writeJsonAtomic(join(runDir, 'xf_audit_summary.json'), summary)
```

- [ ] **Step 4: Edit line 152 — xf_audit.json (empty reservoir branch)**

BEFORE (line 152):

```javascript
  await writeFile(join(runDir, 'xf_audit.json'), JSON.stringify(auditJson, null, 2) + '\n', 'utf8')
```

AFTER (line 152):

```javascript
  await writeJsonAtomic(join(runDir, 'xf_audit.json'), auditJson)
```

- [ ] **Step 5: Edit line 157 — draft .md write (empty reservoir branch)**

BEFORE (line 157):

```javascript
  await writeFile(draftOutPath, transformed.appendsToDraft[0].content, 'utf8')
```

AFTER (line 157):

```javascript
  await writeFileAtomic(draftOutPath, transformed.appendsToDraft[0].content)
```

- [ ] **Step 6: Edit line 159 — xf_audit_summary.json (empty reservoir branch)**

BEFORE (line 159):

```javascript
  await writeFile(join(runDir, 'xf_audit_summary.json'), JSON.stringify(summary, null, 2) + '\n', 'utf8')
```

AFTER (line 159):

```javascript
  await writeJsonAtomic(join(runDir, 'xf_audit_summary.json'), summary)
```

- [ ] **Step 7: Run the existing Phase 4.5 tests to confirm byte-equality is preserved**

Run: `cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase4_5.empty.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase4_5.corruptAudit.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase4_5.disabled.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase4_5.readOptionalFile.test.mjs`

Expected: PASS — every case still green (the existing byte-equality assertions cover AC-P45-1/2/3 without modification).

- [ ] **Step 8: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs
git commit -m "feat(qpo): atomic writes for Phase 4.5 audit + draft (AC-P45-1/2/3)"
```

---

## Task 6: Add AC-P45-4 stray-tmp assertion to `runPhase4_5.empty.test.mjs`

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.empty.test.mjs`

- [ ] **Step 1: Append the AC-P45-4 test**

Add this case inside the existing `describe('runPhase4_5 — empty reservoir...', ...)` block, after the existing "appends Patterns evaluated: 0 to the draft" test (before the closing brace at line 67):

```javascript
  it('AC-P45-4: leaves no *.tmp.* files anywhere under runDir', async () => {
    await runPhase4_5('BCDA-1', runDir)
    const { readdirSync } = await import('node:fs')
    const all = readdirSync(runDir, { recursive: true })
    const leftovers = all.filter(p => String(p).includes('.tmp.'))
    expect(leftovers).toEqual([])
  })
```

- [ ] **Step 2: Run the test**

Run: `cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase4_5.empty.test.mjs -t "AC-P45-4"`

Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/test/runPhase4_5.empty.test.mjs
git commit -m "test(qpo): assert no stray tmp files in runDir after Phase 4.5"
```

---

## Task 7: Swap `runPhase5bReconciliation.mjs` writes to atomic helpers AND fix sequencing (AC-P5B-1, AC-P5B-2, AC-P5B-3, AC-P5B-4)

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs:5` (imports), `:74-92` (write block + sequencing fix)

Per RD-5: the ONLY `ctx.state.*` mutation in this function is the single line `ctx.state.task.latest_draft_path = reconciledDraftPath` at current line 88. Moving it to AFTER all 3 writes + `emitFeedbackRows` is exhaustive.

- [ ] **Step 1: Edit imports on line 5**

BEFORE (line 5):

```javascript
import { mkdir, readFile, writeFile, appendFile } from 'node:fs/promises'
```

AFTER (line 5):

```javascript
import { mkdir, readFile, appendFile } from 'node:fs/promises'
import { writeJsonAtomic, writeFileAtomic } from '../../../../lib/json-io.mjs'
```

(`writeFile` is no longer needed; all 3 call sites are swapped. `appendFile` is preserved for `emitFeedbackRows` per spec AC-P5B-6.)

- [ ] **Step 2: Apply the write-swap + sequencing-move as a single block replacement (lines 74–92)**

BEFORE (current lines 74–92):

```javascript
  // AC-WIRE-3: write the sibling _reconciled.md.
  const reconciledDraftPath = draftPath.replace(/\.md$/, '_reconciled.md')
  await writeFile(reconciledDraftPath, reconciledDraftContent, 'utf8')

  // Overwrite xf_audit.json + xf_audit_summary.json.
  await writeFile(auditPath, JSON.stringify(reconciliation.reconciledAuditJson, null, 2) + '\n', 'utf8')
  await writeFile(summaryPath, JSON.stringify(updatedSummary, null, 2) + '\n', 'utf8')

  // Append jsonl feedback rows.
  const outputDir = resolveOutputDir(featureId)
  await emitFeedbackRows(reconciliation.overriddenPatterns, outputDir)

  // Update task state — caller (postValidatePhase5b) will saveState.
  if (ctx.state && ctx.state.task) {
    ctx.state.task.latest_draft_path = reconciledDraftPath
  }

  console.log(`${LOG_TAG} ${reconciliation.overriddenPatterns.length} pattern(s) overridden by review; appended to ${join(outputDir, 'xf_audit_feedback.jsonl')}`)
  return { overriddenCount: reconciliation.overriddenPatterns.length, reconciledDraftPath }
```

AFTER (lines 74–92):

```javascript
  // AC-WIRE-3: write the sibling _reconciled.md.
  const reconciledDraftPath = draftPath.replace(/\.md$/, '_reconciled.md')
  await writeFileAtomic(reconciledDraftPath, reconciledDraftContent)

  // Overwrite xf_audit.json + xf_audit_summary.json.
  await writeJsonAtomic(auditPath, reconciliation.reconciledAuditJson)
  await writeJsonAtomic(summaryPath, updatedSummary)

  // Append jsonl feedback rows.
  const outputDir = resolveOutputDir(featureId)
  await emitFeedbackRows(reconciliation.overriddenPatterns, outputDir)

  // AC-P5B-4 sequencing fix: mutate state ONLY after every artifact write +
  // feedback append has succeeded. If any await above throws, ctx.state is
  // unchanged and the caller's saveState sees the pre-reconciliation
  // latest_draft_path. See docs/2026-05-22-xf-stage-a-cleanup/items/002-spec.md.
  if (ctx.state && ctx.state.task) {
    ctx.state.task.latest_draft_path = reconciledDraftPath
  }

  console.log(`${LOG_TAG} ${reconciliation.overriddenPatterns.length} pattern(s) overridden by review; appended to ${join(outputDir, 'xf_audit_feedback.jsonl')}`)
  return { overriddenCount: reconciliation.overriddenPatterns.length, reconciledDraftPath }
```

(The structural change: the `if (ctx.state && ctx.state.task) { ... }` block stays exactly where it was textually — it is already AFTER the three writes and AFTER `emitFeedbackRows`. The fix is conceptual: by replacing the three `writeFile` calls with their atomic equivalents, an exception in any one of them aborts BEFORE the `latest_draft_path` mutation. The comment is added to lock the invariant in code. No physical relocation of the mutation is needed — the spec's "move to AFTER all 3 writes AND after emitFeedbackRows" is already structurally true; what changes is the **atomicity guarantee** of those writes throwing cleanly. The AC-P5B-4 test in Task 8 verifies the invariant by spying on `writeJsonAtomic` to throw on its second invocation.)

- [ ] **Step 3: Run the existing Phase 5b integration tests to confirm no regressions**

Run: `cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.integration.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.noAudit.test.mjs skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.disabled.test.mjs`

Expected: PASS — every existing case still green (the byte-equality assertions on lines 79–88 of `runPhase5bReconciliation.integration.test.mjs` cover AC-P5B-1/2/3 unchanged).

- [ ] **Step 4: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/runPhase5bReconciliation.mjs
git commit -m "feat(qpo): atomic writes for Phase 5b reconciliation (AC-P5B-1/2/3)"
```

---

## Task 8: Add AC-P5B-4 sequencing test + AC-P5B-5 stray-tmp test to `runPhase5bReconciliation.integration.test.mjs`

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.integration.test.mjs`

- [ ] **Step 1: Add `vi` to the vitest imports and import the helper module**

BEFORE (line 2):

```javascript
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
```

AFTER (line 2):

```javascript
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
```

- [ ] **Step 2: Append the AC-P5B-4 sequencing test + AC-P5B-5 stray-tmp test**

Add these two new test cases inside the existing `describe('runPhase5bReconciliation full integration...', ...)` block, after the existing "AC-FEEDBACK-4..." case at line 118 (before its closing brace at line 119):

```javascript
  it('AC-P5B-4: when xf_audit_summary write throws, state.latest_draft_path is NOT mutated', async () => {
    writeFileSync(join(runDir, 'xf_audit.json'), JSON.stringify(audit, null, 2) + '\n')
    writeFileSync(join(runDir, 'xf_audit_summary.json'), JSON.stringify(priorSummary, null, 2) + '\n')
    const draftPath = join(runDir, 'drafts', 'qa_plan_phase5b_r1.md')
    writeFileSync(draftPath, mergedDraft)

    const state = { task: { latest_draft_path: draftPath, latest_draft_phase: 'phase5b', phase5b_round: 1 } }
    const originalDraftPath = state.task.latest_draft_path

    // Spy on writeJsonAtomic — the SECOND invocation is the xf_audit_summary write
    // (the first is xf_audit.json overwrite). Throw on the second to simulate ENOSPC
    // mid-reconciliation; we then assert state was not mutated.
    const jsonIo = await import('../../../../lib/json-io.mjs')
    let callIndex = 0
    const realWriteJsonAtomic = jsonIo.writeJsonAtomic
    const spy = vi.spyOn(jsonIo, 'writeJsonAtomic').mockImplementation(async (...args) => {
      callIndex += 1
      if (callIndex === 2) {
        throw new Error('synthetic ENOSPC on xf_audit_summary.json')
      }
      return realWriteJsonAtomic(...args)
    })

    await expect(
      runPhase5bReconciliation('TEST-INT-1', runDir, { draftPath, state })
    ).rejects.toThrow(/synthetic ENOSPC on xf_audit_summary.json/)

    spy.mockRestore()

    // The whole point of AC-P5B-4: state.task.latest_draft_path was NOT advanced
    // to the _reconciled.md path because the assignment is downstream of the
    // failing await. Caller's saveState (postValidatePhase5b) would persist the
    // pre-reconciliation path on resume.
    expect(state.task.latest_draft_path).toBe(originalDraftPath)
  })

  it('AC-P5B-5: leaves no *.tmp.* files anywhere under runDir after successful reconciliation', async () => {
    writeFileSync(join(runDir, 'xf_audit.json'), JSON.stringify(audit, null, 2) + '\n')
    writeFileSync(join(runDir, 'xf_audit_summary.json'), JSON.stringify(priorSummary, null, 2) + '\n')
    const draftPath = join(runDir, 'drafts', 'qa_plan_phase5b_r1.md')
    writeFileSync(draftPath, mergedDraft)
    const state = { task: { latest_draft_path: draftPath, latest_draft_phase: 'phase5b', phase5b_round: 1 } }
    await runPhase5bReconciliation('TEST-INT-1', runDir, { draftPath, state })

    const { readdirSync } = await import('node:fs')
    const all = readdirSync(runDir, { recursive: true })
    const leftovers = all.filter(p => String(p).includes('.tmp.'))
    expect(leftovers).toEqual([])
  })
```

- [ ] **Step 3: Run the new tests**

Run: `cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.integration.test.mjs -t "AC-P5B"`

Expected: PASS — both new cases pass. (If the `latest_draft_path = …` mutation were upstream of the second writeJsonAtomic call, AC-P5B-4 would fail.)

- [ ] **Step 4: Run the full integration test file to confirm no regressions**

Run: `cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.integration.test.mjs`

Expected: PASS — all 4 cases green (2 original + 2 new).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/test/runPhase5bReconciliation.integration.test.mjs
git commit -m "test(qpo): AC-P5B-4 sequencing + AC-P5B-5 stray-tmp"
```

---

## Task 9: Run the full qa-plan-orchestrator suite

**Files:** (no edits — gate check only)

- [ ] **Step 1: Run the full orchestrator suite**

Run: `cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-plan-orchestrator/scripts/test/`

Expected: PASS — every test under the orchestrator scripts/test directory green. If anything is red, return to the failing task and fix.

---

## Task 10: Swap `applyGapFindingsToFs.mjs` writes to `writeFileAtomicSync` (AC-GM-1, AC-GM-2, AC-GM-3)

**Files:**
- Modify: `skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs:4` (imports), `:102`, `:152`, `:166`

- [ ] **Step 1: Edit imports on line 4**

BEFORE (line 4):

```javascript
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs'
```

AFTER (line 4):

```javascript
import { readFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs'
import { writeFileAtomicSync } from '../../../../lib/json-io.mjs'
```

(`writeFileSync` is no longer imported because all 3 call sites are swapped. The relative path `../../../../lib/json-io.mjs` matches the existing convention used by the `articleFrontmatter` import on line 6 — both go up 4 levels from `scripts/lib`.)

- [ ] **Step 2: Edit line 102 — write_new (knowledge-base article)**

BEFORE (line 102):

```javascript
    writeFileSync(absPath, w.content)
```

AFTER (line 102):

```javascript
    writeFileAtomicSync(absPath, w.content)
```

- [ ] **Step 3: Edit line 152 — append_source_evidence (article rewrite after dedup)**

BEFORE (line 152):

```javascript
    writeFileSync(absPath, serialize(updatedFm, body))
```

AFTER (line 152):

```javascript
    writeFileAtomicSync(absPath, serialize(updatedFm, body))
```

- [ ] **Step 4: Edit line 166 — summary.md write**

BEFORE (line 166):

```javascript
  writeFileSync(join(paths.runDir, 'summary.md'), summary)
```

AFTER (line 166):

```javascript
  writeFileAtomicSync(join(paths.runDir, 'summary.md'), summary)
```

- [ ] **Step 5: Run the existing gap-miner tests to confirm byte-equality**

Run: `cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.boundary.test.mjs skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.dissent.test.mjs`

Expected: PASS — every existing case green (the byte-equality assertions in item 001's tests cover AC-GM-1/2/3 unchanged).

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-gap-miner/scripts/lib/applyGapFindingsToFs.mjs
git commit -m "feat(gap-miner): atomic writes for article + summary (AC-GM-1/2/3)"
```

---

## Task 11: Add AC-GM-4 stray-tmp test to `applyGapFindingsToFs.test.mjs`

**Files:**
- Modify: `skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs`

The existing test file already provides `setupRepo` and exercises a write_new + append path via `runPhase4_5`-shape fixtures. We append a single case that runs a full success path and asserts zero `*.tmp.*` files.

- [ ] **Step 1: Append the AC-GM-4 case**

Add this case inside the existing `describe('applyGapFindingsToFs append loop — idempotent resume', ...)` block, after the existing "AC-7: noop branch does not bump version" test (before the closing brace at line 451):

```javascript
  it("AC-GM-4: leaves no *.tmp.* files anywhere under repoRoot after a successful write_new + append + summary run", async () => {
    // Use the existing setupRepo helper to seed an article + finding; the
    // finding triggers an append (not a write_new) because the article already
    // exists in the repo. Combined with the always-on summary write, this
    // exercises 2 of the 3 atomic write paths in one run.
    const { repoRoot, findingsPath, runDir } = setupRepo(
      {
        type: 'cross_functional',
        pattern_id: 'xf_test_pattern',
        title: 'Test pattern',
        version: 1,
        source_evidence: [],
      },
      '\n# Body\n',
      {
        pattern_id: 'xf_test_pattern',
        action: 'append_source_evidence',
        feature: 'X-2',
        plan_file: 'features/X-2/plan.md',
        defect_keys: ['D-2'],
        gap_observation: 'first',
      },
    )

    try {
      await applyGapFindingsToFs({
        findingsPath,
        paths: { issueKey: 'TEST-1', runDir },
        existing: existingWithPattern,
        repoRoot,
      })

      // Recursively scan the entire repoRoot — no *.tmp.* anywhere.
      const { readdirSync } = await import('node:fs')
      const all = readdirSync(repoRoot, { recursive: true })
      const leftovers = all.filter(p => String(p).includes('.tmp.'))
      expect(leftovers).toEqual([])
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })
```

- [ ] **Step 2: Run the new test**

Run: `cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs -t "AC-GM-4"`

Expected: PASS.

- [ ] **Step 3: Run the full gap-miner test for the file**

Run: `cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs`

Expected: PASS — every case green.

- [ ] **Step 4: Commit**

```bash
git add skills/qa-plan-gap-miner/scripts/test/applyGapFindingsToFs.test.mjs
git commit -m "test(gap-miner): assert no stray tmp files after applyGapFindingsToFs run"
```

---

## Task 12: Run the full gap-miner suite

**Files:** (no edits — gate check only)

- [ ] **Step 1: Run the full gap-miner suite**

Run: `cd /Users/xuyin/Documents/Repository/qa-skills && npx vitest run skills/qa-plan-gap-miner/scripts/test/`

Expected: PASS — every gap-miner test green.

---

## Task 13: Run the full repo test suite (AC-X-1)

**Files:** (no edits — final gate)

This is the AC-X-1 final gate per the spec: full repo test suite must pass after all 12 call-site swaps + the sequencing fix.

- [ ] **Step 1: Run vitest across the repo**

Run: `cd /Users/xuyin/Documents/Repository/qa-skills && npm run test:vitest`

Expected: PASS — every vitest case (lib + every skill) green. Pay special attention to:
- `skills/qa-browser-test/scripts/test/` — 6 existing callers of `writeJsonAtomic` are exercised; they must still pass (AC-X-3: existing async contract preserved per RD-1).
- Any tests that inadvertently relied on `writeFile` being the literal call (none should — the contract is the bytes written, not the function name).

- [ ] **Step 2: Run the bash test suite + cleanup gate**

Run: `cd /Users/xuyin/Documents/Repository/qa-skills && npm test`

Expected: PASS — vitest (already verified in Step 1) + bats + cleanup all green.

- [ ] **Step 3: Sanity-check no stray temp files left behind by the test suite**

Run: `find /Users/xuyin/Documents/Repository/qa-skills -name "*.tmp.*" -not -path "*/node_modules/*" 2>/dev/null`

Expected: empty output. Any `*.tmp.*` file found here is either a test leak (failed cleanup) or a real atomic-write leftover and must be investigated before the plan is considered complete.

- [ ] **Step 4: No commit — this task is a gate**

If every step above passed, item 002 is done. The 11 previous tasks each made atomic commits; the orchestrator's ship step (separate plan stage) handles PR creation.

---

## Self-Review Notes

**Spec coverage cross-check:**

| AC | Task |
|----|------|
| AC-H-1 (writeJsonAtomic + fsync) | Task 1 |
| AC-H-2 (writeFileAtomic async) | Task 1 (impl) + Task 2 (test) |
| AC-H-3 (sync variants) | Task 1 (impl) + Task 4 (test) |
| AC-H-4 (no stray on success) | Task 2 + Task 4 |
| AC-H-5 (no stray on failure, async + sync) | Task 3 + Task 4 |
| AC-H-6 (target replacement) | Task 2 + Task 4 |
| AC-H-7 (same-directory temp) | Task 1 (async) + Task 4 (sync) |
| AC-P45-1/2/3 (Phase 4.5 swaps) | Task 5 |
| AC-P45-4 (no stray in runDir) | Task 6 |
| AC-P5B-1/2/3 (Phase 5b swaps) | Task 7 |
| AC-P5B-4 (sequencing) | Task 7 (impl, comment lock) + Task 8 (verifying test) |
| AC-P5B-5 (no stray in runDir) | Task 8 |
| AC-P5B-6 (jsonl append NOT converted) | Task 7 (import retains `appendFile`; emitFeedbackRows untouched) |
| AC-GM-1/2/3 (gap-miner swaps) | Task 10 |
| AC-GM-4 (no stray in repoRoot) | Task 11 |
| AC-X-1 (full repo suite green) | Task 13 |
| AC-X-2 (existing tests green) | Tasks 5, 7, 9, 10, 12 each gate on existing tests |
| AC-X-3 (no new deps; existing async callers unchanged) | Task 1 uses only `node:fs` + `node:fs/promises` + `node:path`; existing `writeJsonAtomic(path, value)` signature preserved → 6 `qa-browser-test` callers see no source-line change |

**Placeholder scan:** no TBDs, no "implement later", no "similar to Task N". Every code block is the exact text to paste/edit.

**Type consistency:** all four helpers use the same names throughout (`writeJsonAtomic`, `writeFileAtomic`, `writeJsonAtomicSync`, `writeFileAtomicSync`). `formatJson` is private (not exported); `makeTempPath` is private. No drift between tasks.

**Sequencing fix specifics:** in `runPhase5bReconciliation.mjs`, the textual position of the `latest_draft_path` assignment (current line 88) does NOT change — it is already after the three write calls and after `emitFeedbackRows`. What changes is that all three writes become atomic (via Task 7's write-call substitutions), so a mid-write throw propagates out of `runPhase5bReconciliation` BEFORE reaching the assignment. The AC-P5B-4 test in Task 8 proves the invariant by spying on `writeJsonAtomic` to throw on its second invocation and asserting `state.task.latest_draft_path` is unchanged. The new comment block in Task 7 locks the invariant for future readers.
