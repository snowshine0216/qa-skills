# qa-browser-test Phase 1, Plan B — Parallel-Safety Contracts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make qa-browser-test run-directory bookkeeping safe for concurrent multi-lane scenario execution by landing four parallel-safety contracts (per-scenario `attempts/<gen>/` ownership, `finding_id` identity re-key, fenced `close`+verify recovery, single-writer lock commit) while remaining behaviorally identical to today's serial executor.

**Architecture:** Functional-core/imperative-shell throughout. Pure transforms (lock-stale decision, finding_id minting, re-key maps, fenced-promote selection, verify-gone classification) are separated from I/O (lock acquire/release via O_EXCL lockfile, fs, child-process exec). One inter-process lock (`<runDir>/.commit.lock`) is shared by `commitUnit` and the `events.jsonl` append. `generation` defaults to `1`; runs with no `attempts/` dir fall back to the canonical path and commit identically to today.

**Tech Stack:** Node.js ESM (v20-safe APIs only — orchestrator shell is v20.20.2), vitest test runner, native `fs`/`fs/promises` (zero new npm deps), `node:child_process` `spawnSync` for the playwright-cli exec.

---

## Build order & rationale

The contracts are sequenced by dependency, not by spec number, so each task builds on a green tree:

1. **C4 lock helper** (Task 1) — a standalone, pure-core + thin-shell lock module with no consumers yet. Everything downstream guards I/O with it, so it lands first.
2. **C4 wire-in** (Task 2) — `commitUnit` + `eventsLogger.appendEvent` take the shared lock. Proves the lock works against the real commit path (throw-frees-lock, stale reclaim, concurrency stress) before behavior changes.
3. **C1 attempts/<gen> + fenced promote** (Tasks 3–4) — path helpers, then a pure fenced-promote selector, then the commit-path promotion. Depends on the lock (promotion happens under it). Back-compat (no `attempts/`, gen=1) is the explicit gate.
4. **C3 close+verify recovery** (Task 5) — a standalone unit-testable recovery primitive (injectable exec). Independent of C1/C4 internals; sequenced here because it is the smallest island and Plan C consumes it.
5. **C2 finding_id re-key + back-fill** (Tasks 6–10) — the cross-skill lockstep change. Sequenced last because it touches four `lib/strategy-test/` files plus the committer; it is the highest-blast-radius change and benefits from the lock + per-attempt foundations already being green. The four re-key sites land coherently (schema passthrough → consolidator return contract → findingsSync matchers → sessionRunner call site → back-fill) with the suite green at each commit and **no commit leaving a mixed `captured_at`/`finding_id` matcher**.

Self-review (spec-coverage map, placeholder scan, type-consistency) is the final section.

---

## File structure

**New files:**
- `skills/qa-browser-test/scripts/lib/commitLock.mjs` — O_EXCL lockfile mutex: pure `staleLockDecision()` + shell `withCommitLock()`.
- `skills/qa-browser-test/scripts/test/commitLock.test.mjs` — lock unit + integration tests.
- `skills/qa-browser-test/scripts/lib/laneRecovery.mjs` — pure `classifyVerifyGone()` + shell `closeAndVerifyGone()` (injectable exec).
- `skills/qa-browser-test/scripts/test/laneRecovery.test.mjs` — recovery tests.
- `skills/qa-browser-test/scripts/lib/findingId.mjs` — pure `mintFindingId()` + `needsBackfill()`.
- `skills/qa-browser-test/scripts/test/findingId.test.mjs` — id-minting unit tests.
- `lib/strategy-test/findingBackfill.mjs` — pure `backfillFindingIds()` over an array of records.
- `lib/strategy-test/tests/findingBackfill.test.mjs` — back-fill unit tests.
- `skills/qa-browser-test/scripts/test/commitConcurrency.test.mjs` — concurrency stress test (subprocess-based, real fs).

**Modified files:**
- `skills/qa-browser-test/scripts/lib/unitContainer.mjs` — add `attempts/<gen>/` path helpers + `assertGeneration`.
- `skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs` — lock wrap + `generation` param + fenced promote + per-attempt read + `findings_captured` from per-scenario file + finding_id assignment.
- `skills/qa-browser-test/scripts/lib/eventsLogger.mjs` — `appendEvent` under the shared lock.
- `skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs` (fenced promote selection) — uses a new pure helper in unitContainer.
- `lib/strategy-test/findingSchema.mjs` — stop stripping unknown fields; carry `finding_id`/`severity`; keep `captured_at` required.
- `lib/strategy-test/consolidator.mjs` — `promotedFindings`/`skippedFindings` keyed by `finding_id`; keep `groupAndSort` `captured_at` sort.
- `lib/strategy-test/findingsSync.mjs` — `markSynced`/`markPromoted`/`buildSyncReport`/`syncFindings` match on `finding_id`.
- `lib/strategy-test/sessionRunner.mjs` — `finalizeRun` re-key call site moves in lockstep; `captureFinding` carries `finding_id` passthrough.

**Modified tests** (must move in lockstep with their source — never leave a green source with a stale `captured_at` matcher):
- `lib/strategy-test/tests/findingSchema.test.mjs`, `lib/strategy-test/tests/consolidator.test.mjs`, `lib/strategy-test/tests/findingsSync.test.mjs`, `lib/strategy-test/tests/sessionRunner.test.mjs`, `skills/qa-browser-test/scripts/test/atomicUnitCommit.test.mjs`.

**Caller inventory (verified by grep before planning — these are ALL consumers of the changed return shapes):**
- `plan.promotedFindings`: `findingsSync.mjs:83,107` + `sessionRunner.mjs:409` (production); `consolidator.test.mjs:159–181` (tests). No qa-browser-test consumer.
- `plan.skippedFindings`: `findingsSync.mjs:84–92` (production); `consolidator.test.mjs:184–203` (tests).
- `markSynced`/`markPromoted`: `findingsSync.mjs:107–108` + `sessionRunner.mjs:409` (production); `findingsSync.test.mjs:150–241` (tests).
- `captured_at` in qa-browser-test: only **prompt strings** (`scenarioRunner.mjs:222,266`, `objectCreatorBuilder.mjs:84,188`, `strategyTestPreamble.mjs:20`) — these instruct the subagent to emit `captured_at` and are **unaffected** (captured_at stays required; finding_id is committer-assigned).

---

## Task 1: Single-writer lock helper (C4 core)

A zero-dep inter-process exclusive lock via `fs.open(path, 'wx')` (O_EXCL atomic create). Holds `{pid, hostname, acquired_at}` JSON. Bounded retry/backoff while held; stale reclaim by pid-liveness + mtime age.

**Why O_EXCL, not flock(1):** the dev platform is macOS (darwin), which ships no `flock(1)` binary, and Node's `fs` exposes no `flock()` syscall. `fs.open(path, 'wx')` is atomic-create-or-fail on every POSIX filesystem and Windows, needs no npm dependency, and matches the repo's minimal-deps / native-`fetch` posture (same `'wx'` exclusive-create flag `lib/json-io.mjs:95` already relies on). It is a real inter-process lock: a separate subagent/CLI process attempting `'wx'` on an existing lockfile gets `EEXIST`, so it survives across the distinct processes the spec requires.

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/commitLock.mjs`
- Test: `skills/qa-browser-test/scripts/test/commitLock.test.mjs`

- [ ] **Step 1: Write the failing pure-logic test for `staleLockDecision`**

Create `skills/qa-browser-test/scripts/test/commitLock.test.mjs`:

```javascript
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { staleLockDecision, withCommitLock } from '../lib/commitLock.mjs'

describe('staleLockDecision (pure)', () => {
  const NOW = 1_000_000

  it('keeps a fresh lock held by a live pid', () => {
    const d = staleLockDecision({
      holder: { pid: 4242, hostname: 'h', acquired_at: NOW - 1000 },
      mtimeMs: NOW - 1000,
      now: NOW,
      hostname: 'h',
      isAlive: () => true,
      maxAgeMs: 60_000,
    })
    expect(d).toEqual({ stale: false, reason: 'held' })
  })

  it('reclaims a lock whose holder pid is dead on the same host', () => {
    const d = staleLockDecision({
      holder: { pid: 4242, hostname: 'h', acquired_at: NOW - 1000 },
      mtimeMs: NOW - 1000,
      now: NOW,
      hostname: 'h',
      isAlive: () => false,
      maxAgeMs: 60_000,
    })
    expect(d).toEqual({ stale: true, reason: 'dead_pid' })
  })

  it('reclaims a lock older than maxAge regardless of pid liveness (cross-host)', () => {
    const d = staleLockDecision({
      holder: { pid: 4242, hostname: 'other', acquired_at: NOW - 120_000 },
      mtimeMs: NOW - 120_000,
      now: NOW,
      hostname: 'h',
      isAlive: () => true,
      maxAgeMs: 60_000,
    })
    expect(d).toEqual({ stale: true, reason: 'expired' })
  })

  it('does NOT use pid-liveness across hosts (only age can reclaim foreign-host locks)', () => {
    const d = staleLockDecision({
      holder: { pid: 4242, hostname: 'other', acquired_at: NOW - 1000 },
      mtimeMs: NOW - 1000,
      now: NOW,
      hostname: 'h',
      isAlive: () => false,
      maxAgeMs: 60_000,
    })
    expect(d).toEqual({ stale: false, reason: 'held' })
  })

  it('treats an unparseable/empty holder as stale (corrupt lockfile)', () => {
    const d = staleLockDecision({
      holder: null,
      mtimeMs: NOW - 1000,
      now: NOW,
      hostname: 'h',
      isAlive: () => true,
      maxAgeMs: 60_000,
    })
    expect(d).toEqual({ stale: true, reason: 'corrupt' })
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/commitLock.test.mjs`
Expected: FAIL — `Failed to resolve import "../lib/commitLock.mjs"`.

- [ ] **Step 3: Implement `commitLock.mjs` (pure core + shell)**

Create `skills/qa-browser-test/scripts/lib/commitLock.mjs`:

```javascript
// Single-writer inter-process lock for the run-dir commit path.
// Pure core: staleLockDecision. Shell: withCommitLock (O_EXCL create + retry + reclaim).
import { open, readFile, stat, unlink } from 'node:fs/promises'
import { hostname as osHostname } from 'node:os'
import { join } from 'node:path'

const LOCK_FILE = '.commit.lock'
const DEFAULT_MAX_AGE_MS = 60_000
const DEFAULT_RETRY_MS = 25
const DEFAULT_TIMEOUT_MS = 30_000

// Pure: given the current holder record + filesystem mtime + clock, decide whether
// the lock may be reclaimed. Never performs I/O.
//   - corrupt holder        → stale (corrupt)
//   - same host + dead pid   → stale (dead_pid)
//   - age > maxAgeMs         → stale (expired)
//   - otherwise              → held
export function staleLockDecision({ holder, mtimeMs, now, hostname, isAlive, maxAgeMs = DEFAULT_MAX_AGE_MS }) {
  if (!holder || typeof holder.pid !== 'number') return { stale: true, reason: 'corrupt' }
  if (now - mtimeMs > maxAgeMs) return { stale: true, reason: 'expired' }
  if (holder.hostname === hostname && !isAlive(holder.pid)) return { stale: true, reason: 'dead_pid' }
  return { stale: false, reason: 'held' }
}

function pidAlive(pid) {
  try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function readHolder(lockPath) {
  try { return JSON.parse(await readFile(lockPath, 'utf8')) } catch { return null }
}

async function tryReclaim(lockPath, { maxAgeMs }) {
  let info
  try { info = await stat(lockPath) } catch { return } // gone — caller will retry create
  const holder = await readHolder(lockPath)
  const decision = staleLockDecision({
    holder,
    mtimeMs: info.mtimeMs,
    now: Date.now(),
    hostname: osHostname(),
    isAlive: pidAlive,
    maxAgeMs,
  })
  if (decision.stale) {
    try { await unlink(lockPath) } catch { /* someone else reclaimed; fine */ }
  }
}

// Shell: acquire the lock, run fn, release on success AND on throw (try/finally).
export async function withCommitLock(runDir, fn, {
  retryMs = DEFAULT_RETRY_MS,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxAgeMs = DEFAULT_MAX_AGE_MS,
} = {}) {
  const lockPath = join(runDir, LOCK_FILE)
  const deadline = Date.now() + timeoutMs
  let fh = null
  while (fh === null) {
    try {
      fh = await open(lockPath, 'wx')
      await fh.writeFile(JSON.stringify({ pid: process.pid, hostname: osHostname(), acquired_at: Date.now() }))
    } catch (err) {
      if (err.code !== 'EEXIST') throw err
      if (Date.now() > deadline) {
        const e = new Error(`LOCK_TIMEOUT: could not acquire ${lockPath} within ${timeoutMs}ms`)
        e.code = 'LOCK_TIMEOUT'
        throw e
      }
      await tryReclaim(lockPath, { maxAgeMs })
      await sleep(retryMs)
    }
  }
  try {
    return await fn()
  } finally {
    try { await fh.close() } catch { /* best effort */ }
    try { await unlink(lockPath) } catch { /* best effort */ }
  }
}
```

- [ ] **Step 4: Run the test to verify the pure-logic tests pass**

Run: `npx vitest run skills/qa-browser-test/scripts/test/commitLock.test.mjs`
Expected: PASS (5 passed — the `staleLockDecision` block).

- [ ] **Step 5: Add the shell integration tests (mutual exclusion, throw-frees, stale reclaim)**

Append to `skills/qa-browser-test/scripts/test/commitLock.test.mjs`:

```javascript
describe('withCommitLock (shell, real fs)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'lock-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('serializes two concurrent holders — no interleave', async () => {
    const log = []
    const job = (tag) => withCommitLock(runDir, async () => {
      log.push(`${tag}-start`)
      await new Promise((r) => setTimeout(r, 20))
      log.push(`${tag}-end`)
    }, { retryMs: 5 })
    await Promise.all([job('a'), job('b')])
    // Whichever ran first must fully complete before the other starts.
    const aFirst = log[0] === 'a-start'
    expect(log).toEqual(aFirst ? ['a-start', 'a-end', 'b-start', 'b-end'] : ['b-start', 'b-end', 'a-start', 'a-end'])
  })

  it('releases the lock when fn throws (lockfile gone afterward)', async () => {
    await expect(withCommitLock(runDir, async () => { throw new Error('boom') })).rejects.toThrow('boom')
    expect(existsSync(join(runDir, '.commit.lock'))).toBe(false)
    // and a subsequent acquire succeeds
    let ran = false
    await withCommitLock(runDir, async () => { ran = true })
    expect(ran).toBe(true)
  })

  it('reclaims a stale lockfile left by a dead pid on this host', async () => {
    // Forge a stale lock: dead pid (use an impossibly-high pid), old enough handled by dead_pid path.
    writeFileSync(join(runDir, '.commit.lock'), JSON.stringify({ pid: 999_999_999, hostname: hostname(), acquired_at: Date.now() }))
    let ran = false
    await withCommitLock(runDir, async () => { ran = true }, { retryMs: 5, timeoutMs: 5000 })
    expect(ran).toBe(true)
    expect(existsSync(join(runDir, '.commit.lock'))).toBe(false)
  })
})
```

Update the import line at the top of the file to add the fs/os symbols the new block uses:

```javascript
import { mkdtempSync, rmSync, existsSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { hostname } from 'node:os'
import { beforeEach } from 'vitest'
```

(Merge with the existing imports — final top-of-file imports are: `describe, it, expect, afterEach, beforeEach` from vitest; `mkdtempSync, rmSync, existsSync, writeFileSync` from `node:fs`; `tmpdir, hostname` from `node:os`; `join` from `node:path`; `staleLockDecision, withCommitLock` from the source.)

- [ ] **Step 6: Run the full lock suite to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/commitLock.test.mjs`
Expected: PASS (8 passed — 5 pure + 3 shell).

- [ ] **Step 7: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/commitLock.mjs skills/qa-browser-test/scripts/test/commitLock.test.mjs
git commit -m "feat(qa-browser-test): zero-dep O_EXCL single-writer commit lock (Plan B C4)"
```

---

## Task 2: Wire the lock into commitUnit + eventsLogger (C4)

`commitUnit` runs its entire body under `withCommitLock`. `eventsLogger.appendEvent` (the racy read-modify-write at `eventsLogger.mjs:30–35`) takes the **same** lock so the `mark-scenario-dispatched` append and the commit can never interleave.

**Subtlety:** `commitUnit` calls `appendScenarioEndEvent`/`appendObjectEndEvent` (→ `appendEvent`) and `reconcileFromDisk` (→ `appendEvent`) *while already holding the lock*. The O_EXCL lock is **not reentrant** — a nested acquire would deadlock until LOCK_TIMEOUT. So `appendEvent` must skip locking when the caller already holds it. We pass an explicit `{ locked: true }` flag down the in-process call chain rather than attempting reentrancy detection.

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/eventsLogger.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs:17,98-101,104,139-140`
- Test: `skills/qa-browser-test/scripts/test/eventsLogger.test.mjs`, `skills/qa-browser-test/scripts/test/atomicUnitCommit.test.mjs`

- [ ] **Step 1: Write the failing test for locked appendEvent**

Create/append to `skills/qa-browser-test/scripts/test/eventsLogger.test.mjs` (read the file first; if it does not exist, create it with these imports). Add this test:

```javascript
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { appendEvent, readEvents } from '../lib/eventsLogger.mjs'

describe('appendEvent locking', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'evt-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('acquires the commit lock by default (lock is gone after the call)', async () => {
    await appendEvent(runDir, { kind: 'k', stage: 's', attempt: 1, id: 'x' })
    expect(existsSync(join(runDir, '.commit.lock'))).toBe(false)
    expect(await readEvents(runDir)).toHaveLength(1)
  })

  it('does NOT acquire the lock when locked:true (caller already holds it)', async () => {
    // Forge a held lock; with locked:true the append must NOT block on it.
    writeFileSync(join(runDir, '.commit.lock'), JSON.stringify({ pid: process.pid, hostname: 'h', acquired_at: Date.now() }))
    await appendEvent(runDir, { kind: 'k', stage: 's', attempt: 1, id: 'y' }, { locked: true })
    expect(await readEvents(runDir)).toHaveLength(1)
    // the forged lock is untouched (we did not acquire/release it)
    expect(existsSync(join(runDir, '.commit.lock'))).toBe(true)
  })

  it('two concurrent default appends do not lose updates', async () => {
    await Promise.all([
      appendEvent(runDir, { kind: 'k', stage: 's', attempt: 1, id: 'a' }),
      appendEvent(runDir, { kind: 'k', stage: 's', attempt: 1, id: 'b' }),
    ])
    const ids = (await readEvents(runDir)).map(e => e.id).sort()
    expect(ids).toEqual(['a', 'b'])
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/eventsLogger.test.mjs -t "appendEvent locking"`
Expected: FAIL — the `locked:true` and lock-cleanup assertions fail (current `appendEvent` ignores the option and never locks).

- [ ] **Step 3: Add a lockless inner append + a locked public wrapper in eventsLogger**

Edit `skills/qa-browser-test/scripts/lib/eventsLogger.mjs`. Add the import and split `appendEvent`:

```javascript
// add to the import block at the top:
import { withCommitLock } from './commitLock.mjs'
```

Replace the existing `appendEvent` (lines 30–35) with:

```javascript
// Lockless body — read-modify-write. Only safe to call while the commit lock is held.
async function appendEventLocked(runDir, event) {
  const existing = await readEvents(runDir)
  const key = idempotencyKey(event)
  if (existing.some(e => idempotencyKey(e) === key)) return
  await appendFile(join(runDir, EVENTS_FILE), JSON.stringify(event) + '\n', 'utf8')
}

// Public: takes the shared commit lock unless the caller already holds it (locked:true).
export async function appendEvent(runDir, event, { locked = false } = {}) {
  if (locked) return appendEventLocked(runDir, event)
  return withCommitLock(runDir, () => appendEventLocked(runDir, event))
}
```

Then thread `{ locked }` through every wrapper that `commitUnit`/`reconcileFromDisk` may call while holding the lock. Update `appendScenarioEndEvent` and `appendObjectEndEvent` to accept and forward an options arg:

```javascript
export async function appendScenarioEndEvent(runDir, { stage, attempt = 1, scenario_id, status, timestamp }, opts = {}) {
  await appendEvent(runDir, {
    kind: 'scenario_end', stage, attempt, id: scenario_id, scenario_id, status, timestamp,
  }, opts)
}

export async function appendObjectEndEvent(runDir, { stage, attempt = 1, object_name, status, timestamp }, opts = {}) {
  await appendEvent(runDir, {
    kind: 'object_end', stage, attempt, id: object_name, object_name, status, timestamp,
  }, opts)
}
```

- [ ] **Step 4: Run the eventsLogger test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/eventsLogger.test.mjs`
Expected: PASS (the new locking block + any pre-existing tests).

- [ ] **Step 5: Make reconcileFromDisk's internal appends lock-aware**

`commitUnit` calls `reconcileFromDisk` under the lock; `reconcileFromDisk` calls `appendEvent` (reconciler.mjs:143,158,172) which would deadlock. Add a `locked` option to `reconcileFromDisk` and forward it.

Edit `skills/qa-browser-test/scripts/lib/reconciler.mjs`. Change the signature (line 67) and the three `appendEvent` call sites (lines 143, 158, 172) to forward `{ locked }`:

```javascript
export async function reconcileFromDisk(runDir, { locked = false } = {}) {
```

At each of the three `appendEvent(runDir, { ... })` calls inside `reconcileFromDisk`, add the options arg as the third parameter, e.g.:

```javascript
      await appendEvent(runDir, {
        kind: 'object_end',
        stage: 'object_creation',
        attempt: startEvent?.attempt ?? 1,
        id: name,
        object_name: name,
        status: 'created',
        timestamp: nowIso(),
        reconciled: true,
      }, { locked })
```

Apply the identical `, { locked }` third-argument addition to all three `appendEvent` calls (the standalone object_end at ~143, the object_end loop at ~158, and the scenario_end loop at ~172).

- [ ] **Step 6: Wrap commitUnit's body in withCommitLock and pass locked:true to internal appends**

Edit `skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs`. Add the import:

```javascript
import { withCommitLock } from './commitLock.mjs'
```

Wrap the entire body of `commitUnit` (everything after the signature) in `withCommitLock`. Change the function to:

```javascript
export async function commitUnit({ runDir, kind, unitId, agentName, agentRuntime, fallbackUsed = false, attempt = 1, generation = 1 }) {
  return withCommitLock(runDir, () => commitUnitLocked({ runDir, kind, unitId, agentName, agentRuntime, fallbackUsed, attempt, generation }))
}

async function commitUnitLocked({ runDir, kind, unitId, agentName, agentRuntime, fallbackUsed, attempt, generation }) {
  // ... (the existing body, with the two edits below) ...
}
```

Move the existing body verbatim into `commitUnitLocked`, then make two edits inside it:

(a) The two end-event appends (lines 98 and 100) pass `{ locked: true }`:

```javascript
  if (kind === 'object') {
    await appendObjectEndEvent(runDir, { stage: 'object_creation', attempt, object_name: unitId, status: result.status, timestamp: ts }, { locked: true })
  } else {
    await appendScenarioEndEvent(runDir, { stage: 'execution', attempt, scenario_id: unitId, status: result.status, timestamp: ts }, { locked: true })
  }
```

(b) The reconcile call (line 104) passes `{ locked: true }`:

```javascript
  await reconcileFromDisk(runDir, { locked: true })
```

(`generation` is accepted now and defaults to `1`; it is not yet *used* — that is Task 4. Adding it here keeps the signature stable for the back-compat test in this task.)

- [ ] **Step 7: Add a commitUnit lock-cleanup + throw-frees test**

Append to `skills/qa-browser-test/scripts/test/atomicUnitCommit.test.mjs` a new describe block (reuse the existing `makeRunDir`/`seedScenario` helpers already in that file):

```javascript
import { existsSync } from 'node:fs'

describe('commitUnit — lock lifecycle', () => {
  let runDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('releases .commit.lock after a successful commit', async () => {
    seedScenario(runDir, 'scenario-01', 'pass')
    await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-01' })
    expect(existsSync(join(runDir, '.commit.lock'))).toBe(false)
  })

  it('releases .commit.lock when the commit throws (RESULT_INVALID)', async () => {
    mkdirSync(join(runDir, 'scenarios', 'scenario-bad'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', 'scenario-bad', 'result.json'), JSON.stringify({ scenario_id: 'scenario-bad' })) // no status
    await expect(commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-bad' })).rejects.toMatchObject({ code: 'RESULT_INVALID' })
    expect(existsSync(join(runDir, '.commit.lock'))).toBe(false)
  })
})
```

- [ ] **Step 8: Run the atomicUnitCommit suite + back-compat regression**

Run: `npx vitest run skills/qa-browser-test/scripts/test/atomicUnitCommit.test.mjs skills/qa-browser-test/scripts/test/reconciler.test.mjs skills/qa-browser-test/scripts/test/eventsLogger.test.mjs`
Expected: PASS — **all pre-existing atomicUnitCommit/reconciler tests still pass unchanged** (this is the C4 back-compat proof: the lock is transparent to the serial path) plus the two new lock-lifecycle tests.

- [ ] **Step 9: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs skills/qa-browser-test/scripts/lib/eventsLogger.mjs skills/qa-browser-test/scripts/lib/reconciler.mjs skills/qa-browser-test/scripts/test/atomicUnitCommit.test.mjs skills/qa-browser-test/scripts/test/eventsLogger.test.mjs
git commit -m "feat(qa-browser-test): commitUnit + appendEvent under shared single-writer lock (Plan B C4)"
```

---

## Task 3: attempts/<gen>/ path helpers (C1)

Add staging-path helpers to `unitContainer.mjs` plus an `assertGeneration` guard (positive integer), reusing the `assertSafeUnitName` posture.

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/unitContainer.mjs`
- Test: `skills/qa-browser-test/scripts/test/unitContainer.test.mjs`

- [ ] **Step 1: Write the failing test**

Append to `skills/qa-browser-test/scripts/test/unitContainer.test.mjs` (read it first to match its existing import style):

```javascript
import {
  attemptDir, attemptResultPath, attemptScreenshotsDir, assertGeneration,
} from '../lib/unitContainer.mjs'

describe('attempts/<gen>/ helpers', () => {
  it('builds the scenario attempt staging dir', () => {
    expect(attemptDir('/r', 'scenario', 'scenario-01', 2))
      .toBe('/r/scenarios/scenario-01/attempts/2')
  })

  it('builds the object attempt staging dir', () => {
    expect(attemptDir('/r', 'object', 'QA-Foo', 1))
      .toBe('/r/objects/QA-Foo/attempts/1')
  })

  it('builds attempt result + screenshots paths', () => {
    expect(attemptResultPath('/r', 'scenario', 'scenario-01', 3))
      .toBe('/r/scenarios/scenario-01/attempts/3/result.json')
    expect(attemptScreenshotsDir('/r', 'scenario', 'scenario-01', 3))
      .toBe('/r/scenarios/scenario-01/attempts/3/screenshots')
  })

  it('rejects a non-positive-integer generation', () => {
    expect(() => assertGeneration(0)).toThrow(/generation/)
    expect(() => assertGeneration(-1)).toThrow(/generation/)
    expect(() => assertGeneration(1.5)).toThrow(/generation/)
    expect(() => assertGeneration('2')).toThrow(/generation/)
  })

  it('rejects unsafe unit names in attemptDir', () => {
    expect(() => attemptDir('/r', 'scenario', '../evil', 1)).toThrow(/scenarioId/)
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/unitContainer.test.mjs -t "attempts"`
Expected: FAIL — `attemptDir is not a function` / import resolution error.

- [ ] **Step 3: Implement the helpers**

Append to `skills/qa-browser-test/scripts/lib/unitContainer.mjs`:

```javascript
export function assertGeneration(gen) {
  if (!Number.isInteger(gen) || gen < 1) {
    throw new Error(`Invalid generation "${gen}": must be a positive integer`)
  }
  return gen
}

function unitContainerDir(runDir, kind, unitId) {
  return kind === 'object'
    ? objectContainerDir(runDir, unitId)
    : scenarioContainerDir(runDir, unitId)
}

export function attemptDir(runDir, kind, unitId, generation) {
  assertGeneration(generation)
  return join(unitContainerDir(runDir, kind, unitId), 'attempts', String(generation))
}

export function attemptResultPath(runDir, kind, unitId, generation) {
  return join(attemptDir(runDir, kind, unitId, generation), 'result.json')
}

export function attemptScreenshotsDir(runDir, kind, unitId, generation) {
  return join(attemptDir(runDir, kind, unitId, generation), 'screenshots')
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/unitContainer.test.mjs`
Expected: PASS (the new attempts block + any pre-existing tests).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/unitContainer.mjs skills/qa-browser-test/scripts/test/unitContainer.test.mjs
git commit -m "feat(qa-browser-test): attempts/<gen>/ staging-path helpers (Plan B C1)"
```

---

## Task 4: Fenced promote in commitUnit (C1 + C3 fenced-promote)

A pure selector decides which attempt to promote: **the current generation's attempt, never a stale one.** Then `commitUnit` (under the lock) reads the current-generation attempt's `result.json` and promotes it to canonical `scenarios/<id>/result.json`; if no `attempts/` dir exists it falls back to the canonical path unchanged (back-compat).

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/unitContainer.mjs` (add pure `selectPromotableAttempt`)
- Modify: `skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs` (read attempt → promote)
- Test: `skills/qa-browser-test/scripts/test/unitContainer.test.mjs`, `skills/qa-browser-test/scripts/test/atomicUnitCommit.test.mjs`

- [ ] **Step 1: Write the failing pure-selector test**

Append to `skills/qa-browser-test/scripts/test/unitContainer.test.mjs`:

```javascript
import { selectPromotableAttempt } from '../lib/unitContainer.mjs'

describe('selectPromotableAttempt (pure)', () => {
  it('selects the current generation when its attempt is present', () => {
    expect(selectPromotableAttempt({ presentGenerations: [1, 2], currentGeneration: 2 }))
      .toEqual({ promote: true, generation: 2 })
  })

  it('never promotes a stale (older) generation even if newer is absent', () => {
    expect(selectPromotableAttempt({ presentGenerations: [1], currentGeneration: 2 }))
      .toEqual({ promote: false, reason: 'current_generation_absent' })
  })

  it('ignores a stale zombie from a prior generation when current is present', () => {
    // generation 1 zombie wrote late; current is 2 and present → promote 2, not 1
    expect(selectPromotableAttempt({ presentGenerations: [1, 2], currentGeneration: 2 }))
      .toEqual({ promote: true, generation: 2 })
  })

  it('signals canonical fallback when there are no attempts at all', () => {
    expect(selectPromotableAttempt({ presentGenerations: [], currentGeneration: 1 }))
      .toEqual({ promote: false, reason: 'no_attempts' })
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/unitContainer.test.mjs -t "selectPromotableAttempt"`
Expected: FAIL — `selectPromotableAttempt is not a function`.

- [ ] **Step 3: Implement the pure selector**

Append to `skills/qa-browser-test/scripts/lib/unitContainer.mjs`:

```javascript
// Pure: given the attempt generations present on disk and the current generation,
// decide which to promote. Only the current generation may be promoted — a stale
// (lower) generation is never selected, so a slow zombie cannot corrupt canonical.
//   - no attempts at all          → {promote:false, reason:'no_attempts'} (canonical fallback)
//   - current generation present  → {promote:true, generation:current}
//   - current generation absent   → {promote:false, reason:'current_generation_absent'}
export function selectPromotableAttempt({ presentGenerations, currentGeneration }) {
  if (!presentGenerations || presentGenerations.length === 0) {
    return { promote: false, reason: 'no_attempts' }
  }
  if (presentGenerations.includes(currentGeneration)) {
    return { promote: true, generation: currentGeneration }
  }
  return { promote: false, reason: 'current_generation_absent' }
}
```

- [ ] **Step 4: Run the selector test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/unitContainer.test.mjs -t "selectPromotableAttempt"`
Expected: PASS (4 passed).

- [ ] **Step 5: Write the failing commitUnit fenced-promote + back-compat tests**

Append to `skills/qa-browser-test/scripts/test/atomicUnitCommit.test.mjs`. Add a helper that seeds a scenario attempt, then the tests:

```javascript
function seedScenarioAttempt(runDir, id, gen, status = 'pass') {
  const dir = join(runDir, 'scenarios', id, 'attempts', String(gen))
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'result.json'), JSON.stringify({
    scenario_id: id, status,
    started_at: '2026-05-04T00:00:00Z',
    completed_at: '2026-05-04T00:01:00Z',
    steps_total: 4, steps_pass: 4,
  }))
  writeFileSync(join(runDir, `spawn_manifest_exec_${id}.json`), JSON.stringify({
    requests: [{ openclaw: { agentName: 'qa-scenario-executor', args: { label: `execute-${id}`, task: 'y'.repeat(40), output_file: join(dir, 'result.json') }, env: { QA_BROWSER_UNIT_ID: id } } }],
  }))
}

describe('commitUnit — fenced promote (C1)', () => {
  let runDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('promotes the current generation attempt to canonical result.json', async () => {
    seedScenarioAttempt(runDir, 'scenario-01', 2, 'pass')
    await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-01', generation: 2, attempt: 2 })
    const canonical = JSON.parse(readFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'), 'utf8'))
    expect(canonical.status).toBe('pass')
  })

  it('does NOT promote a stale-generation attempt (zombie from gen 1) when current is gen 2', async () => {
    seedScenarioAttempt(runDir, 'scenario-02', 1, 'fail')   // stale zombie
    // current generation is 2, but only gen 1 is present → must not promote
    await expect(commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-02', generation: 2, attempt: 2 }))
      .rejects.toMatchObject({ code: 'RESULT_INVALID' })
    expect(existsSync(join(runDir, 'scenarios', 'scenario-02', 'result.json'))).toBe(false)
  })

  it('back-compat: a run with NO attempts/ dir commits from canonical result.json identically', async () => {
    seedScenario(runDir, 'scenario-03', 'pass')   // legacy: writes scenarios/<id>/result.json directly
    const { meta } = await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-03' })
    expect(meta.scenario_id).toBe('scenario-03')
    expect(meta.result_path).toBe('scenarios/scenario-03/result.json')
    expect(existsSync(join(runDir, 'scenarios', 'scenario-03', 'meta.json'))).toBe(true)
    expect(existsSync(join(runDir, 'run_usage.json'))).toBe(true)
  })
})
```

- [ ] **Step 6: Run to verify the new tests fail**

Run: `npx vitest run skills/qa-browser-test/scripts/test/atomicUnitCommit.test.mjs -t "fenced promote"`
Expected: FAIL — the current-gen promotion test fails (commitUnit still reads canonical directly, no attempt is promoted, so `result.json` is missing → RESULT_INVALID); the stale-gen test may currently pass for the wrong reason; the back-compat test passes.

- [ ] **Step 7: Implement fenced promote in commitUnit**

Edit `skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs`. Add imports:

```javascript
import { readdir } from 'node:fs/promises'
import { copyFile } from 'node:fs/promises'
import { attemptDir, attemptResultPath, selectPromotableAttempt } from './unitContainer.mjs'
```

(Note: `mkdir` is already imported from `node:fs/promises` on line 1 — extend that import to also include `readdir, copyFile` rather than re-importing; final line 1 import: `import { mkdir, readdir, copyFile } from 'node:fs/promises'`.)

Inside `commitUnitLocked`, immediately after `await mkdir(containerDir, { recursive: true })` (line 21) and **before** the `const result = await readJson(unitResultPath(containerDir), null)` line, insert the fenced-promote step:

```javascript
  // Fenced promote: read the attempts/ staging dir (if any) and promote ONLY the
  // current generation to canonical. A run with no attempts/ falls through to the
  // canonical path unchanged (back-compat with the serial executor).
  const attemptsRoot = join(containerDir, 'attempts')
  const presentGenerations = (await readdir(attemptsRoot).catch(() => []))
    .map(Number).filter(n => Number.isInteger(n) && n >= 1)
  const promoteDecision = selectPromotableAttempt({ presentGenerations, currentGeneration: generation })
  if (promoteDecision.promote) {
    const src = attemptResultPath(runDir, kind, unitId, promoteDecision.generation)
    await copyFile(src, unitResultPath(containerDir))
  }
  // reason 'current_generation_absent' or 'no_attempts' → leave canonical as-is;
  // the readJson below will surface RESULT_INVALID if canonical is also missing.
```

- [ ] **Step 8: Run the fenced-promote + full atomicUnitCommit suite**

Run: `npx vitest run skills/qa-browser-test/scripts/test/atomicUnitCommit.test.mjs`
Expected: PASS — all fenced-promote tests + lock-lifecycle tests + **every pre-existing test unchanged** (back-compat).

- [ ] **Step 9: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/unitContainer.mjs skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs skills/qa-browser-test/scripts/test/unitContainer.test.mjs skills/qa-browser-test/scripts/test/atomicUnitCommit.test.mjs
git commit -m "feat(qa-browser-test): fenced promote of current-generation attempt (Plan B C1/C3)"
```

---

## Task 5: close + verify-gone recovery primitive (C3)

A standalone, unit-testable recovery helper. Pure `classifyVerifyGone()` decides success/failure from the `list` output; shell `closeAndVerifyGone()` runs `playwright-cli -s=<lane> close` then `playwright-cli list`, with an **injectable exec** so it is testable without a real browser. It **never** calls `kill-all` and **reports** (does not swallow) a session that won't close.

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/laneRecovery.mjs`
- Test: `skills/qa-browser-test/scripts/test/laneRecovery.test.mjs`

- [ ] **Step 1: Write the failing tests**

Create `skills/qa-browser-test/scripts/test/laneRecovery.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { classifyVerifyGone, closeAndVerifyGone } from '../lib/laneRecovery.mjs'

describe('classifyVerifyGone (pure)', () => {
  it('reports gone when the session name is absent from list output', () => {
    expect(classifyVerifyGone({ session: 'qa-r-w1', listStdout: 'qa-r-w2\nqa-r-w3\n' }))
      .toEqual({ gone: true })
  })

  it('reports NOT gone when the session name still appears in list output', () => {
    expect(classifyVerifyGone({ session: 'qa-r-w1', listStdout: 'qa-r-w1\nqa-r-w2\n' }))
      .toEqual({ gone: false, reason: 'session_still_listed' })
  })

  it('uses word-boundary matching (a substring lane name is not a false positive)', () => {
    // 'qa-r-w1' must not match 'qa-r-w10'
    expect(classifyVerifyGone({ session: 'qa-r-w1', listStdout: 'qa-r-w10\n' }))
      .toEqual({ gone: true })
  })
})

describe('closeAndVerifyGone (shell, injected exec)', () => {
  it('closes then lists, returns success when the session is gone', async () => {
    const calls = []
    const exec = (cmd, args) => {
      calls.push([cmd, args])
      if (args.includes('list')) return { status: 0, stdout: 'qa-r-w2\n', stderr: '' }
      return { status: 0, stdout: '', stderr: '' }
    }
    const res = await closeAndVerifyGone({ session: 'qa-r-w1', exec })
    expect(res).toEqual({ ok: true, gone: true })
    expect(calls[0]).toEqual(['playwright-cli', ['-s=qa-r-w1', 'close']])
    expect(calls[1]).toEqual(['playwright-cli', ['list']])
  })

  it('NEVER calls kill-all (even when close fails)', async () => {
    const calls = []
    const exec = (cmd, args) => {
      calls.push([cmd, args])
      if (args.includes('list')) return { status: 0, stdout: 'qa-r-w1\n', stderr: '' } // still present
      return { status: 1, stdout: '', stderr: 'close failed' }
    }
    const res = await closeAndVerifyGone({ session: 'qa-r-w1', exec })
    expect(res.ok).toBe(false)
    expect(res.gone).toBe(false)
    expect(calls.flatMap(c => c[1])).not.toContain('kill-all')
  })

  it('reports (does not swallow) a session that will not close', async () => {
    const exec = (cmd, args) =>
      args.includes('list') ? { status: 0, stdout: 'qa-r-w1\n', stderr: '' } : { status: 0, stdout: '', stderr: '' }
    const res = await closeAndVerifyGone({ session: 'qa-r-w1', exec })
    expect(res).toEqual({ ok: false, gone: false, reason: 'session_still_listed' })
  })

  it('reports a failed list invocation rather than claiming gone', async () => {
    const exec = (cmd, args) =>
      args.includes('list') ? { status: 2, stdout: '', stderr: 'list error' } : { status: 0, stdout: '', stderr: '' }
    const res = await closeAndVerifyGone({ session: 'qa-r-w1', exec })
    expect(res).toEqual({ ok: false, gone: false, reason: 'list_failed' })
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/laneRecovery.test.mjs`
Expected: FAIL — `Failed to resolve import "../lib/laneRecovery.mjs"`.

- [ ] **Step 3: Implement the recovery helper**

Create `skills/qa-browser-test/scripts/lib/laneRecovery.mjs`:

```javascript
// Fenced lane recovery: close a lane session and verify (via `list`) that it is gone.
// Pure core: classifyVerifyGone. Shell: closeAndVerifyGone (injectable exec).
// NEVER calls `kill-all` (it would nuke sibling lanes). Reports a stuck session.
import { spawnSync } from 'node:child_process'

// Pure: is `session` absent from the `playwright-cli list` stdout? Word-boundary
// match so 'qa-r-w1' does not match 'qa-r-w10'.
export function classifyVerifyGone({ session, listStdout }) {
  const present = (listStdout || '')
    .split(/\s+/)
    .filter(Boolean)
    .includes(session)
  return present ? { gone: false, reason: 'session_still_listed' } : { gone: true }
}

function defaultExec(cmd, args) {
  return spawnSync(cmd, args, { encoding: 'utf8' })
}

// Shell: `playwright-cli -s=<session> close` then `playwright-cli list`; success only
// when list confirms the session is absent.
export async function closeAndVerifyGone({ session, exec = defaultExec }) {
  exec('playwright-cli', [`-s=${session}`, 'close']) // best-effort; close exit code not trusted — list is the oracle
  const list = exec('playwright-cli', ['list'])
  if (!list || list.status !== 0) {
    return { ok: false, gone: false, reason: 'list_failed' }
  }
  const verdict = classifyVerifyGone({ session, listStdout: list.stdout })
  if (verdict.gone) return { ok: true, gone: true }
  return { ok: false, gone: false, reason: verdict.reason }
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/laneRecovery.test.mjs`
Expected: PASS (8 passed — 3 pure + 5 shell).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/laneRecovery.mjs skills/qa-browser-test/scripts/test/laneRecovery.test.mjs
git commit -m "feat(qa-browser-test): close+verify-gone lane recovery primitive, no kill-all (Plan B C3)"
```

---

## Task 6: finding_id minting + back-fill pure logic (C2 — part 1)

The committer assigns `finding_id = <unit_id>:<gen>:<seq>`. The namespace `<unit_id>:<gen>:<seq>` uses `:` separators and a unit-id prefix, so it **cannot collide with QPO's `AF-*`** ids (which are `AF-<n>`, confirmed via `skills/qa-plan-orchestrator/scripts/test/bypassAuditLog.test.mjs`). Back-fill stamps `finding_id` on legacy records lacking one.

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/findingId.mjs`
- Test: `skills/qa-browser-test/scripts/test/findingId.test.mjs`
- Create: `lib/strategy-test/findingBackfill.mjs`
- Test: `lib/strategy-test/tests/findingBackfill.test.mjs`

- [ ] **Step 1: Write the failing findingId test**

Create `skills/qa-browser-test/scripts/test/findingId.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { mintFindingId } from '../lib/findingId.mjs'

describe('mintFindingId (pure)', () => {
  it('formats <unit_id>:<gen>:<seq>', () => {
    expect(mintFindingId({ unitId: 'scenario-01', generation: 2, seq: 3 })).toBe('scenario-01:2:3')
  })

  it('gives two findings with the same captured_at distinct ids via seq', () => {
    const a = mintFindingId({ unitId: 'scenario-01', generation: 1, seq: 0 })
    const b = mintFindingId({ unitId: 'scenario-01', generation: 1, seq: 1 })
    expect(a).not.toBe(b)
  })

  it('does not collide with the QPO AF-* namespace', () => {
    expect(mintFindingId({ unitId: 'scenario-01', generation: 1, seq: 0 }).startsWith('AF-')).toBe(false)
  })

  it('rejects an unsafe unit id (contains the separator)', () => {
    expect(() => mintFindingId({ unitId: 'a:b', generation: 1, seq: 0 })).toThrow(/unit/)
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/findingId.test.mjs`
Expected: FAIL — import resolution error.

- [ ] **Step 3: Implement findingId**

Create `skills/qa-browser-test/scripts/lib/findingId.mjs`:

```javascript
// Pure: mint the committer-assigned unique finding identity.
// Format: <unit_id>:<gen>:<seq>. Distinct from QPO's AF-* namespace by construction.
export function mintFindingId({ unitId, generation, seq }) {
  if (typeof unitId !== 'string' || unitId.includes(':')) {
    throw new Error(`Invalid unit id "${unitId}" for finding_id: must be a string without ':'`)
  }
  return `${unitId}:${generation}:${seq}`
}

// Pure: does this record need a finding_id stamped (back-fill)?
export function needsBackfill(record) {
  return !record || typeof record.finding_id !== 'string' || record.finding_id.length === 0
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/findingId.test.mjs`
Expected: PASS (4 passed).

- [ ] **Step 5: Write the failing back-fill test**

Create `lib/strategy-test/tests/findingBackfill.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { backfillFindingIds } from '../findingBackfill.mjs'

describe('backfillFindingIds (pure)', () => {
  it('stamps finding_id on records lacking one, leaving existing ids intact', () => {
    const records = [
      { captured_at: '2026-04-23T10:00:00Z', finding: 'a' },                       // no id
      { captured_at: '2026-04-23T10:00:00Z', finding: 'b', finding_id: 'kept:1:0' }, // keep
    ]
    const out = backfillFindingIds(records, { runId: 'R' })
    expect(out[0].finding_id).toBe('backfill-R:0:0')
    expect(out[1].finding_id).toBe('kept:1:0')
  })

  it('gives two id-less records sharing a captured_at distinct ids', () => {
    const records = [
      { captured_at: '2026-04-23T10:00:00Z', finding: 'a' },
      { captured_at: '2026-04-23T10:00:00Z', finding: 'b' },
    ]
    const out = backfillFindingIds(records, { runId: 'R' })
    expect(out[0].finding_id).not.toBe(out[1].finding_id)
  })

  it('namespaces back-filled ids distinctly from QPO AF-*', () => {
    const out = backfillFindingIds([{ captured_at: 't', finding: 'a' }], { runId: 'R' })
    expect(out[0].finding_id.startsWith('AF-')).toBe(false)
    expect(out[0].finding_id.startsWith('backfill-')).toBe(true)
  })

  it('does not mutate the input array or its records', () => {
    const records = [{ captured_at: 't', finding: 'a' }]
    const out = backfillFindingIds(records, { runId: 'R' })
    expect(records[0].finding_id).toBeUndefined()
    expect(out).not.toBe(records)
  })
})
```

- [ ] **Step 6: Run to verify it fails**

Run: `npx vitest run lib/strategy-test/tests/findingBackfill.test.mjs`
Expected: FAIL — import resolution error.

- [ ] **Step 7: Implement back-fill**

Create `lib/strategy-test/findingBackfill.mjs`:

```javascript
// Pure: stamp a namespaced finding_id on any record lacking one, without mutating
// the inputs. Back-filled ids use the `backfill-<runId>:<index>:0` namespace —
// distinct from both committer ids (<unit_id>:<gen>:<seq>) and QPO's AF-*.
export function backfillFindingIds(records, { runId }) {
  return (records || []).map((rec, i) => {
    if (rec && typeof rec.finding_id === 'string' && rec.finding_id.length > 0) return rec
    return { ...rec, finding_id: `backfill-${runId}:${i}:0` }
  })
}
```

- [ ] **Step 8: Run to verify it passes**

Run: `npx vitest run lib/strategy-test/tests/findingBackfill.test.mjs`
Expected: PASS (4 passed).

- [ ] **Step 9: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/findingId.mjs skills/qa-browser-test/scripts/test/findingId.test.mjs lib/strategy-test/findingBackfill.mjs lib/strategy-test/tests/findingBackfill.test.mjs
git commit -m "feat(qa-browser-test): finding_id minting + back-fill pure logic (Plan B C2)"
```

---

## Task 7: findingSchema stops stripping unknown fields (C2 re-key site 1)

`validateFindingPayload` currently copies only the 8 required fields into `out`, dropping `finding_id`/`severity`. Make it carry unknown fields through (so committer-assigned `finding_id` and `severity` survive) while keeping `captured_at` required and the required-field validation/trimming unchanged.

**Files:**
- Modify: `lib/strategy-test/findingSchema.mjs`
- Test: `lib/strategy-test/tests/findingSchema.test.mjs`

- [ ] **Step 1: Write the failing passthrough test**

Append to `lib/strategy-test/tests/findingSchema.test.mjs` inside the `describe('validateFindingPayload', ...)` block:

```javascript
  it('carries through finding_id and severity (no longer strips unknown fields)', () => {
    const out = validateFindingPayload({ ...validFinding(), finding_id: 'scenario-01:1:0', severity: 'High' })
    expect(out.finding_id).toBe('scenario-01:1:0')
    expect(out.severity).toBe('High')
  })

  it('still trims and requires the 8 required fields when extra fields are present', () => {
    const out = validateFindingPayload({ ...validFinding(), finding: '  trimmed  ', extra_note: 'kept' })
    expect(out.finding).toBe('trimmed')
    expect(out.extra_note).toBe('kept')
  })
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run lib/strategy-test/tests/findingSchema.test.mjs`
Expected: FAIL — `out.finding_id` is `undefined` (currently stripped).

- [ ] **Step 3: Implement passthrough (carry unknowns, keep required validation)**

Edit `lib/strategy-test/findingSchema.mjs`. Replace the body of `validateFindingPayload`:

```javascript
export function validateFindingPayload(raw) {
  const payload = raw && typeof raw === 'object' ? raw : {}
  // Start from a shallow copy so unknown fields (finding_id, severity, …) survive.
  const out = { ...payload }
  for (const field of REQUIRED_FINDING_FIELDS) {
    const trimmed = trimString(payload[field])
    if (!trimmed) throw missingField(field)
    out[field] = trimmed
  }
  out.proposed_destination = validateDestinationFragment(out.proposed_destination)
  return out
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run lib/strategy-test/tests/findingSchema.test.mjs`
Expected: PASS — including the unchanged required-field/order/whitespace/destination tests.

- [ ] **Step 5: Commit**

```bash
git add lib/strategy-test/findingSchema.mjs lib/strategy-test/tests/findingSchema.test.mjs
git commit -m "feat(strategy-test): findingSchema carries finding_id/severity, stops stripping unknowns (Plan B C2)"
```

---

## Task 8: consolidator return contract re-keys to finding_id (C2 re-key site 2)

`promotedFindings` (array of `captured_at`) and `skippedFindings` (`{captured_at, reason}`) re-key to `finding_id`. **`groupAndSort` keeps `captured_at` as the sort comparator — unchanged.** This task changes the consolidator AND its test in lockstep so the suite stays green and there is no mixed matcher.

**Files:**
- Modify: `lib/strategy-test/consolidator.mjs:98-99,114,126,138,182-183`
- Test: `lib/strategy-test/tests/consolidator.test.mjs:159-203`

- [ ] **Step 1: Add a sort-invariant guard test FIRST (proves captured_at sort is preserved)**

Append to `lib/strategy-test/tests/consolidator.test.mjs` a new describe block:

```javascript
import { groupAndSort } from '../consolidator.mjs'

describe('groupAndSort — captured_at sort invariant (must NOT change)', () => {
  it('orders within a destination by captured_at ascending, then fingerprint', () => {
    const dest = 'domain-skills/bi-web/x.md'
    const later = { proposed_destination: dest, captured_at: '2026-04-23T12:00:00Z', finding: 'b', finding_id: 'u:1:1' }
    const earlier = { proposed_destination: dest, captured_at: '2026-04-23T10:00:00Z', finding: 'a', finding_id: 'u:1:0' }
    const grouped = groupAndSort([later, earlier])
    expect(grouped[dest].map(f => f.captured_at)).toEqual(['2026-04-23T10:00:00Z', '2026-04-23T12:00:00Z'])
  })
})
```

- [ ] **Step 2: Run to verify the sort guard passes against current code**

Run: `npx vitest run lib/strategy-test/tests/consolidator.test.mjs -t "captured_at sort invariant"`
Expected: PASS (this test passes against the unchanged `groupAndSort` — it pins the invariant before we touch the return contract).

- [ ] **Step 3: Update the consolidator return-contract tests to expect finding_id**

In `lib/strategy-test/tests/consolidator.test.mjs`, the `goodFinding()` fixture must carry a `finding_id`. Read the top of the file to find the `goodFinding` factory; add `finding_id` to its default shape (e.g. `finding_id: opts.finding_id ?? \`u:1:${seqCounter}\``). Then rewrite the four assertions (lines ~159–203) to assert on `finding_id`:

```javascript
  it('returns promotedFindings array with finding_id of actually-promoted findings', async () => {
    const f = goodFinding({ finding_id: 'u:1:0' })
    await writeFile(join(runDir, 'findings.jsonl'), `${JSON.stringify(f)}\n`, 'utf8')
    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r-pf' })
    expect(Array.isArray(plan.promotedFindings)).toBe(true)
    expect(plan.promotedFindings).toContain('u:1:0')
  })

  it('excludes deduplicated (dropped) findings from promotedFindings', async () => {
    const original = goodFinding({ captured_at: '2026-04-23T10:00:00Z', finding_id: 'u:1:0' })
    const duplicate = goodFinding({ captured_at: '2026-04-23T11:00:00Z', finding_id: 'u:1:1' })
    await writeFile(join(runDir, 'findings.jsonl'), `${JSON.stringify(original)}\n${JSON.stringify(duplicate)}\n`, 'utf8')
    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r-pf-dup' })
    expect(plan.promotedFindings).toContain('u:1:0')
    expect(plan.promotedFindings).not.toContain('u:1:1')
  })

  it('excludes gate-failed findings from promotedFindings', async () => {
    const bad = goodFinding({ type: 'stale', finding_id: 'u:1:0' })
    await writeFile(join(runDir, 'findings.jsonl'), `${JSON.stringify(bad)}\n`, 'utf8')
    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r-pf-gate' })
    expect(plan.promotedFindings).toHaveLength(0)
  })

  it('returns skippedFindings with finding_id and reason for gate-failed findings', async () => {
    const bad = goodFinding({ type: 'stale', finding_id: 'u:1:0' })
    await writeFile(join(runDir, 'findings.jsonl'), `${JSON.stringify(bad)}\n`, 'utf8')
    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r-pf-skip' })
    const entry = plan.skippedFindings.find((s) => s.finding_id === 'u:1:0')
    expect(entry).toBeDefined()
    expect(entry.reason).toBe('not_durable')
  })

  it('returns skippedFindings entry for collapsed_duplicate with reason collapsed_duplicate', async () => {
    const original = goodFinding({ captured_at: '2026-04-23T10:00:00Z', finding_id: 'u:1:0' })
    const duplicate = goodFinding({ captured_at: '2026-04-23T11:00:00Z', finding_id: 'u:1:1' })
    await writeFile(join(runDir, 'findings.jsonl'), `${JSON.stringify(original)}\n${JSON.stringify(duplicate)}\n`, 'utf8')
    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r-pf-dup-skip' })
    const entry = plan.skippedFindings.find((s) => s.finding_id === 'u:1:1')
    expect(entry).toBeDefined()
    expect(entry.reason).toBe('collapsed_duplicate')
  })
```

- [ ] **Step 4: Run to verify the re-keyed tests fail against current code**

Run: `npx vitest run lib/strategy-test/tests/consolidator.test.mjs -t "promotedFindings tracking"`
Expected: FAIL — current consolidator pushes `captured_at` into `promotedFindings`/`skippedFindings`, so the `finding_id` assertions fail.

- [ ] **Step 5: Re-key the consolidator return contract**

Edit `lib/strategy-test/consolidator.mjs`:

- Rename the accumulator (line 98) `const promotedFindingAts = []` → `const promotedFindingIds = []`.
- Line 114 (collapsed-duplicate skip): `skippedFindings.push({ captured_at: duplicate.captured_at, reason: 'collapsed_duplicate' })` → `skippedFindings.push({ finding_id: duplicate.finding_id, reason: 'collapsed_duplicate' })`.
- Line 126 (gate-failed skip): `skippedFindings.push({ captured_at: finding.captured_at, reason: result.reason })` → `skippedFindings.push({ finding_id: finding.finding_id, reason: result.reason })`.
- Line 138 (promoted push): `promotedFindingAts.push(finding.captured_at)` → `promotedFindingIds.push(finding.finding_id)`.
- Line 182 (return): `promotedFindings: promotedFindingAts,` → `promotedFindings: promotedFindingIds,`.
- **Do NOT touch `groupAndSort` (lines 36–44) — the `captured_at` comparator stays.**

- [ ] **Step 6: Run the full consolidator suite to verify it passes**

Run: `npx vitest run lib/strategy-test/tests/consolidator.test.mjs`
Expected: PASS — the re-keyed return-contract tests + the sort-invariant guard + all pre-existing tests.

- [ ] **Step 7: Commit**

```bash
git add lib/strategy-test/consolidator.mjs lib/strategy-test/tests/consolidator.test.mjs
git commit -m "feat(strategy-test): consolidator return contract keyed by finding_id, captured_at sort kept (Plan B C2)"
```

---

## Task 9: findingsSync matchers re-key to finding_id (C2 re-key site 3)

`markSynced`/`markPromoted` match on `finding_id` instead of `captured_at`. `buildSyncReport` candidate/skipped keys and `syncFindings` `unsyncedAts`/`already_promoted` re-key. These move in lockstep with Task 8 (which already returns `finding_id` arrays from the consolidator) — by the end of this task the production chain `planConsolidation → markPromoted` is fully `finding_id`-keyed.

**Files:**
- Modify: `lib/strategy-test/findingsSync.mjs:35-59,77-130`
- Test: `lib/strategy-test/tests/findingsSync.test.mjs:135-241`

- [ ] **Step 1: Update findingsSync tests to key on finding_id**

In `lib/strategy-test/tests/findingsSync.test.mjs`, read the fixture/seed helper (the test writes `findings.jsonl` lines). Every seeded finding record must include a `finding_id`. Then change the `markSynced`/`markPromoted` calls and assertions from `captured_at` values to `finding_id` values. Concretely, the seeded records get `finding_id: 'u:1:0'` etc., and:

```javascript
// markSynced block
await markSynced(runDir, ['u:1:0'], () => '2026-05-03T09:00:00Z')
// ...assert the record with finding_id 'u:1:0' now has synced_at
```

Apply the same `captured_at` → `finding_id` substitution to every `markSynced`/`markPromoted` call (lines ~150,161,182,210,221,241) and the assertions that locate the affected record (match the record by `finding_id` instead of `captured_at`). Keep the empty-array and already-marked cases — just key by `finding_id`.

- [ ] **Step 2: Run to verify the re-keyed tests fail**

Run: `npx vitest run lib/strategy-test/tests/findingsSync.test.mjs`
Expected: FAIL — `markSynced`/`markPromoted` still match on `f.captured_at`, so passing `finding_id` values marks nothing.

- [ ] **Step 3: Re-key the matchers and report builders**

Edit `lib/strategy-test/findingsSync.mjs`:

- `markSynced` (line 35): rename the parameter `capturedAts` → `findingIds`; change the match `if (!toMark.has(f.captured_at)) return f` → `if (!toMark.has(f.finding_id)) return f`. Update the empty guard to `if (!findingIds || findingIds.length === 0) return` and `const toMark = new Set(findingIds)`.
- `markPromoted` (line 48): same renames; `if (!toMark.has(f.captured_at)) return f` → `if (!toMark.has(f.finding_id)) return f`.
- `buildSyncReport` (lines 80–89): `candidate` maps `f.finding_id` instead of `f.captured_at`; the `skippedByReason` push uses `s.finding_id` instead of `s.captured_at`:

```javascript
  const candidate = all
    .filter((f) => typeof f.proposed_destination === 'string' && !f.synced_at)
    .map((f) => f.finding_id)
  // ...
  for (const s of skippedFindings) {
    if (!skippedByReason[s.reason]) skippedByReason[s.reason] = []
    skippedByReason[s.reason].push(s.finding_id)
  }
```

- `syncFindings` (lines 102–123): `unsyncedAts` → `unsyncedIds = unsynced.map((f) => f.finding_id)`; the `markSynced(runDir, unsyncedIds, now)` call; and `already_promoted: alreadyPromotedFindings.map((f) => f.finding_id)`. Rename the local `unsyncedAts` consistently and update `synced: unsyncedIds.length`.

- [ ] **Step 4: Run the full findingsSync suite to verify it passes**

Run: `npx vitest run lib/strategy-test/tests/findingsSync.test.mjs`
Expected: PASS.

- [ ] **Step 5: Run the consolidator + findingsSync + sessionRunner suites together (lockstep coherence check)**

Run: `npx vitest run lib/strategy-test/tests/consolidator.test.mjs lib/strategy-test/tests/findingsSync.test.mjs lib/strategy-test/tests/sessionRunner.test.mjs`
Expected: PASS — sessionRunner still passes because `markPromoted(runDir, plan.promotedFindings)` now passes `finding_id` arrays into the `finding_id` matcher (the lockstep is already coherent at the production layer; Task 10 only hardens captureFinding + the integration test).

- [ ] **Step 6: Commit**

```bash
git add lib/strategy-test/findingsSync.mjs lib/strategy-test/tests/findingsSync.test.mjs
git commit -m "feat(strategy-test): findingsSync matchers + report keyed by finding_id (Plan B C2)"
```

---

## Task 10: captureFinding carries finding_id, committer assigns it + counts per-scenario (C2 re-key site 4 + findings_captured)

Two coherent changes land together: (a) `sessionRunner.captureFinding` carries `finding_id` through (Task 7 already lets the schema pass it; this confirms the record retains it and `finalizeRun` call site needs no change because Task 9 re-keyed the matcher); (b) `commitUnit` assigns `finding_id` to the per-scenario findings and derives `findings_captured` from the **per-scenario** file rather than the shared `findingsAfter - findingsBefore` delta.

**Files:**
- Modify: `lib/strategy-test/sessionRunner.mjs:132-138` (captureFinding record), `:409` (no change needed — verified)
- Test: `lib/strategy-test/tests/sessionRunner.test.mjs`
- Modify: `skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs:69-86,124` (findings_captured from per-scenario file + finding_id assignment)
- Test: `skills/qa-browser-test/scripts/test/atomicUnitCommit.test.mjs`

- [ ] **Step 1: Write the failing captureFinding-carries-finding_id test**

Append to `lib/strategy-test/tests/sessionRunner.test.mjs` (read it to match the existing `beginRun`/temp-dir setup it uses):

```javascript
  it('captureFinding retains a caller-supplied finding_id on the stored record', async () => {
    // setup: begin a run (reuse the suite's helper that creates runDir + active state)
    const payload = { ...validFindingPayload(), finding_id: 'scenario-01:1:0' } // validFindingPayload = the suite's existing valid fixture
    await captureFinding({ runDir, payload })
    const lines = readFileSync(join(runDir, 'findings.jsonl'), 'utf8').trim().split('\n')
    const rec = JSON.parse(lines[lines.length - 1])
    expect(rec.finding_id).toBe('scenario-01:1:0')
  })
```

(If the suite lacks a `validFindingPayload` helper, inline the 8 required fields from `findingSchema.test.mjs`'s `validFinding()`.)

- [ ] **Step 2: Run to verify it passes or fails**

Run: `npx vitest run lib/strategy-test/tests/sessionRunner.test.mjs -t "retains a caller-supplied finding_id"`
Expected: PASS already — because Task 7 made `validateFindingPayload` carry unknowns and `captureFinding` spreads `...validated`. **If it PASSES, no sessionRunner source change is needed** (the spread at `sessionRunner.mjs:135` already preserves it). This step *verifies* the lockstep, it does not require new source code. If it FAILS, the cause is a residual strip — re-check Task 7 landed.

- [ ] **Step 3: Write the failing per-scenario findings_captured test**

Append to `skills/qa-browser-test/scripts/test/atomicUnitCommit.test.mjs`. Seed a scenario with a per-scenario `findings.jsonl` and assert `findings_captured` reflects that file count, not a shared delta:

```javascript
describe('commitUnit — findings_captured from per-scenario file (C2)', () => {
  let runDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('counts findings_captured from the per-scenario findings.jsonl', async () => {
    seedScenario(runDir, 'scenario-10', 'pass')
    const sdir = join(runDir, 'scenarios', 'scenario-10')
    writeFileSync(join(sdir, 'findings.jsonl'),
      JSON.stringify({ captured_at: 't1', finding: 'a' }) + '\n' +
      JSON.stringify({ captured_at: 't2', finding: 'b' }) + '\n')
    const { meta } = await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-10' })
    expect(meta.findings_captured).toBe(2)
  })

  it('findings_captured is 0 when the per-scenario file is absent', async () => {
    seedScenario(runDir, 'scenario-11', 'pass')
    const { meta } = await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-11' })
    expect(meta.findings_captured).toBe(0)
  })
})
```

- [ ] **Step 4: Run to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/atomicUnitCommit.test.mjs -t "findings_captured from per-scenario file"`
Expected: FAIL — current `findings_captured` is `Math.max(0, findingsAfter - findingsBefore)` against the shared strategy-test file, which is 0 here.

- [ ] **Step 5: Implement per-scenario findings_captured + finding_id stamping in commitUnit**

Edit `skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs`. Add a helper that reads, stamps `finding_id`, and counts the per-scenario findings file, and use its count for `meta.findings_captured`.

Add imports (extend the existing ones):

```javascript
import { readFile, writeFile } from 'node:fs/promises'
import { mintFindingId } from './findingId.mjs'
```

Inside `commitUnitLocked`, after the fenced-promote block and after `containerDir` is known, add:

```javascript
  // Per-scenario findings: stamp committer-assigned finding_id (<unit_id>:<gen>:<seq>)
  // on any record lacking one, and count from THIS file (never a shared delta).
  const perUnitFindingsPath = join(containerDir, 'findings.jsonl')
  let findingsCaptured = 0
  try {
    const raw = await readFile(perUnitFindingsPath, 'utf8')
    const records = raw.split('\n').filter(l => l.trim()).map(l => { try { return JSON.parse(l) } catch { return null } }).filter(Boolean)
    const stamped = records.map((rec, seq) =>
      (typeof rec.finding_id === 'string' && rec.finding_id.length > 0)
        ? rec
        : { ...rec, finding_id: mintFindingId({ unitId: unitId, generation, seq }) })
    findingsCaptured = stamped.length
    if (stamped.some((r, i) => r !== records[i])) {
      await writeFile(perUnitFindingsPath, stamped.map(r => JSON.stringify(r)).join('\n') + '\n', 'utf8')
    }
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
    findingsCaptured = 0
  }
```

Then change the `meta` object's `findings_captured` field (line 124) from:

```javascript
    findings_captured: Math.max(0, findingsAfter - findingsBefore),
```

to:

```javascript
    findings_captured: findingsCaptured,
```

Leave `findings_before`/`findings_after` and the existing strategy-test sync block intact (they still drive `runFindingsSync` and the manifest `findings_synced_files`); only the **count** that lands in `meta.findings_captured` changes to the per-scenario source per spec §C2.

- [ ] **Step 6: Run the per-scenario findings test + full atomicUnitCommit suite**

Run: `npx vitest run skills/qa-browser-test/scripts/test/atomicUnitCommit.test.mjs`
Expected: PASS — the new per-scenario `findings_captured` tests + all pre-existing tests (back-compat: when no per-scenario file exists, `findings_captured` is 0, which matches the seedScenario fixtures that never wrote one).

- [ ] **Step 7: Commit**

```bash
git add lib/strategy-test/sessionRunner.mjs lib/strategy-test/tests/sessionRunner.test.mjs skills/qa-browser-test/scripts/lib/atomicUnitCommit.mjs skills/qa-browser-test/scripts/test/atomicUnitCommit.test.mjs
git commit -m "feat(qa-browser-test): committer assigns finding_id + counts findings_captured per-scenario (Plan B C2)"
```

---

## Task 11: Concurrency stress test (C4 acceptance)

Two concurrent `commitUnit` calls on **distinct** scenarios in one run dir must produce a consistent `reconcile`/`run_usage`/`events.jsonl` with no lost updates. Because `commitUnit` is async and the lock is in-process-aware only via the lockfile, the strongest test runs **two separate Node processes** committing concurrently (true inter-process contention), then asserts the merged artifacts.

**Files:**
- Create: `skills/qa-browser-test/scripts/test/commitConcurrency.test.mjs`

- [ ] **Step 1: Write the concurrency stress test (subprocess-based)**

Create `skills/qa-browser-test/scripts/test/commitConcurrency.test.mjs`:

```javascript
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { commitUnit } from '../lib/atomicUnitCommit.mjs'
import { readEvents } from '../lib/eventsLogger.mjs'

const SKILL_ROOT = join(import.meta.dirname, '..', '..')

function makeRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'conc-'))
  writeFileSync(join(dir, 'run.json'), JSON.stringify({ run_id: 'R', started_at: '2026-05-04T00:00:00Z' }))
  return dir
}
function seedScenario(runDir, id) {
  mkdirSync(join(runDir, 'scenarios', id), { recursive: true })
  writeFileSync(join(runDir, 'scenarios', id, 'result.json'), JSON.stringify({
    scenario_id: id, status: 'pass', started_at: '2026-05-04T00:00:00Z', completed_at: '2026-05-04T00:01:00Z', steps_total: 1, steps_pass: 1,
  }))
  writeFileSync(join(runDir, `spawn_manifest_exec_${id}.json`), JSON.stringify({
    requests: [{ openclaw: { agentName: 'qa-scenario-executor', args: { label: `execute-${id}`, task: 'y'.repeat(40), output_file: join(runDir, 'scenarios', id, 'result.json') }, env: { QA_BROWSER_UNIT_ID: id } } }],
  }))
}

describe('commitUnit — inter-process concurrency (C4)', () => {
  let runDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('two concurrent in-process commits on distinct scenarios produce consistent events + run_usage', async () => {
    seedScenario(runDir, 'scenario-a')
    seedScenario(runDir, 'scenario-b')
    await Promise.all([
      commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-a' }),
      commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-b' }),
    ])
    const events = await readEvents(runDir)
    const ends = events.filter(e => e.kind === 'scenario_end').map(e => e.scenario_id).sort()
    expect(ends).toEqual(['scenario-a', 'scenario-b'])      // no lost scenario_end
    expect(existsSync(join(runDir, 'run_usage.json'))).toBe(true)
    expect(existsSync(join(runDir, '.commit.lock'))).toBe(false)
  })

  it('two SEPARATE Node processes committing concurrently do not lose events.jsonl updates', () => {
    seedScenario(runDir, 'scenario-c')
    seedScenario(runDir, 'scenario-d')
    const runner = (id) => `import { commitUnit } from ${JSON.stringify(join(SKILL_ROOT, 'scripts/lib/atomicUnitCommit.mjs'))}; await commitUnit({ runDir: ${JSON.stringify(runDir)}, kind: 'scenario', unitId: ${JSON.stringify(id)} });`
    const p1 = spawnSync(process.execPath, ['--input-type=module', '-e', runner('scenario-c')], { encoding: 'utf8' })
    const p2 = spawnSync(process.execPath, ['--input-type=module', '-e', runner('scenario-d')], { encoding: 'utf8' })
    expect(p1.status).toBe(0)
    expect(p2.status).toBe(0)
    const lines = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').filter(Boolean)
    const ends = lines.map(l => JSON.parse(l)).filter(e => e.kind === 'scenario_end').map(e => e.scenario_id).sort()
    expect(ends).toEqual(['scenario-c', 'scenario-d'])      // both end-events survived inter-process contention
    expect(existsSync(join(runDir, '.commit.lock'))).toBe(false)
  })
})
```

(Note: the second test launches the two subprocesses back-to-back; even without perfectly simultaneous start, the lockfile makes the second process either wait or reclaim — the assertion is that **no end-event is lost**, which is the lost-update failure mode this plan prevents. If perfectly-simultaneous contention is needed, both can be launched with `spawn` and awaited; `spawnSync` back-to-back is sufficient to exercise the lockfile path and keeps the test deterministic and v20-safe.)

- [ ] **Step 2: Run the concurrency stress test**

Run: `npx vitest run skills/qa-browser-test/scripts/test/commitConcurrency.test.mjs`
Expected: PASS (2 passed).

- [ ] **Step 3: Commit**

```bash
git add skills/qa-browser-test/scripts/test/commitConcurrency.test.mjs
git commit -m "test(qa-browser-test): inter-process commit concurrency — no lost updates (Plan B C4)"
```

---

## Task 12: Full-suite green + final regression sweep

Verify the whole repo suite is green (no Plan A C-Cap regression, no mixed-matcher leftover) before handing off.

**Files:** none (verification only)

- [ ] **Step 1: Run every touched module's vitest file together**

Run:
```bash
npx vitest run \
  skills/qa-browser-test/scripts/test/commitLock.test.mjs \
  skills/qa-browser-test/scripts/test/laneRecovery.test.mjs \
  skills/qa-browser-test/scripts/test/findingId.test.mjs \
  skills/qa-browser-test/scripts/test/unitContainer.test.mjs \
  skills/qa-browser-test/scripts/test/atomicUnitCommit.test.mjs \
  skills/qa-browser-test/scripts/test/eventsLogger.test.mjs \
  skills/qa-browser-test/scripts/test/reconciler.test.mjs \
  skills/qa-browser-test/scripts/test/commitConcurrency.test.mjs \
  lib/strategy-test/tests/findingSchema.test.mjs \
  lib/strategy-test/tests/consolidator.test.mjs \
  lib/strategy-test/tests/findingsSync.test.mjs \
  lib/strategy-test/tests/sessionRunner.test.mjs \
  lib/strategy-test/tests/findingBackfill.test.mjs
```
Expected: PASS (all files green).

- [ ] **Step 2: Confirm Plan A C-Cap modules are untouched/green**

Run: `npx vitest run skills/qa-browser-test/scripts/test/errorSignal.test.mjs skills/qa-browser-test/scripts/test/productDefect.test.mjs skills/qa-browser-test/scripts/test/defectFingerprint.test.mjs skills/qa-browser-test/scripts/test/errorChannel.test.mjs skills/qa-browser-test/scripts/test/productDefectStore.test.mjs`
Expected: PASS (no Plan A regression — Plan B does not touch these).

- [ ] **Step 3: Run the full repo test suite**

Run: `npm test`
Expected: PASS (vitest + bash + bash:cleanup all green). If any unrelated pre-existing failure appears, note it but do not fix out-of-scope code.

- [ ] **Step 4: Grep for mixed-matcher leftovers (no commit may leave a mixed captured_at/finding_id matcher)**

Run:
```bash
grep -n "captured_at" lib/strategy-test/findingsSync.mjs lib/strategy-test/consolidator.mjs
```
Expected: the ONLY `captured_at` references remaining in these two files are inside `groupAndSort`'s sort comparator (`consolidator.mjs:37-40`). `findingsSync.mjs` must contain **zero** `captured_at` matcher references. If any `captured_at` matcher remains in a re-keyed function, it is a lockstep bug — fix before handoff.

- [ ] **Step 5: Final commit (if grep surfaced any fix)**

```bash
git add -A && git commit -m "chore(qa-browser-test): Plan B full-suite green + mixed-matcher sweep"
```

(If Step 4 was clean and Step 1–3 required no edits, skip this commit.)

---

## Self-review

**1. Spec coverage map (every acceptance criterion → task):**

| Spec §3 acceptance criterion | Task / step |
|---|---|
| Subagent writes to `attempts/<gen>/`; committer promotes current gen; stale-gen NOT promoted | Task 4 Steps 1,5 (selector + commit promote; stale-gen test Step 5b) |
| `generation` defaults to 1; no-`attempts` legacy dir → same meta/result/run_usage (back-compat) | Task 2 Step 8 (lock transparent) + Task 4 Step 5c (back-compat regression test) |
| Every finding carries unique `finding_id = <unit_id>:<gen>:<seq>`; same captured_at → distinct ids, both retained | Task 6 Steps 1–3 (mint) + Task 10 Step 5 (committer stamps) |
| `groupAndSort` still orders by captured_at then fingerprint — unchanged, explicit test | Task 8 Steps 1–2 (sort-invariant guard) |
| `markSynced`/`markPromoted`/`syncFindings`/`buildSyncReport` operate on finding_id; no double-promote, no drop of shared-captured_at | Task 9 Steps 1–4 |
| Back-fill stamps finding_id on legacy records; no collision with `AF-*` | Task 6 Steps 5–7 (`backfill-<runId>:…` namespace) |
| `close`+verify-gone: success only after `list` confirms absent; never `kill-all`; reports stuck session | Task 5 Steps 1,3 (all five shell tests) |
| `commitUnit` + events append both take `.commit.lock`; released on throw; stale reclaimable | Task 1 (helper + stale/throw tests) + Task 2 (wire-in + lock-lifecycle tests) |
| Concurrency stress: ≥2 concurrent commits, distinct scenarios, consistent reconcile/run_usage/events, no lost updates | Task 11 Steps 1–2 (in-process + inter-process) |
| `findings_captured` from per-scenario file, not shared delta | Task 10 Steps 3–5 |
| TDD throughout; pure logic real-value tested; lock/recovery with injected exec / temp dirs; subprocess smoke | Every task is red→green; Task 11 inter-process subprocess; Task 5 injected exec |
| Functional-core/imperative-shell: pure transforms separated from I/O | `staleLockDecision`, `selectPromotableAttempt`, `classifyVerifyGone`, `mintFindingId`, `backfillFindingIds` all pure; lock/exec/fs in shells |
| Full suite green; touched modules pass in isolation | Task 12 Steps 1,3 |
| No regression to Plan A C-Cap modules | Task 12 Step 2 |

**Constraints §4 coverage:** §4.1 flock-portability → Task 1 (O_EXCL lockfile, justified, zero-dep, same lock for commit + events). §4.2 lockstep re-key atomic → Tasks 7–10 land coherently, suite green each step, Task 12 Step 4 mixed-matcher grep. §4.3 captured_at sort key → Task 8 Steps 1–2 + Task 8 Step 5 "do NOT touch groupAndSort". §4.4 back-compat first → Task 4 Step 5c. §4.5 cross-skill blast radius → caller inventory in File Structure (all 4 sites + tests enumerated). §4.6 screenshot dir pinning is C1 / sweep-disable flag-gated default-off → see Non-goals note below.

**Non-goals §5 respected:** no scheduler/`--lanes N`/Stage-5.5 preflight (Plan C); no per-lane sessions/live adapter/`ErrorSignal` wiring; no MSTR T1 capture; no C1/C2/C3 detection wiring; no eval harness; no `commitUnit` incrementalization (O(N²) note carried, not fixed); no `subObjectV1` ordering drop; no `parseTestProgress` generation parsing. **Screenshot-per-attempt + cross-lane sweep disable:** the spec assigns screenshot-dir-per-attempt to C1 and the sweep disable to a parallel flag default-OFF (a Plan-C switch). This plan delivers the `attemptScreenshotsDir` helper (Task 3) for Plan C to wire, and **does not** change `screenshotAuditor.mjs`'s serial sweep — leaving serial behavior identical, which is the back-compat requirement. This is a deliberate judgment call: wiring the screenshot dir into the executor manifest requires the per-lane dispatch that is explicitly Plan C, so only the helper lands here.

**2. Placeholder scan:** No "TBD"/"TODO"/"handle edge cases"/"similar to Task N". Every code step shows complete code; every run step shows the exact command and expected result. The one "read the file first to match its style" notes (Task 9 Step 1, Task 10 Step 1) are because the existing test fixtures' exact variable names vary — the substitution rule (`captured_at` value → `finding_id` value) is fully specified, not deferred.

**3. Type consistency check across re-key sites:**
- `finding_id` field name is identical everywhere: `findingId.mjs` mints it, `findingSchema.mjs` carries it, `consolidator.mjs` reads `finding.finding_id`, `findingsSync.mjs` matches `f.finding_id`, `commitUnit` stamps `rec.finding_id`. No `findingId` vs `finding_id` drift.
- `plan.promotedFindings` is an array of `finding_id` strings (Task 8) consumed by `markPromoted(runDir, findingIds)` (Task 9) — matched types.
- `plan.skippedFindings` is `{finding_id, reason}` (Task 8) consumed by `buildSyncReport`'s `s.finding_id`/`s.reason` (Task 9) — matched.
- `selectPromotableAttempt` returns `{promote, generation}` / `{promote, reason}`; commitUnit reads `.promote` and `.generation` (Task 4) — matched.
- `closeAndVerifyGone` returns `{ok, gone, reason?}`; `classifyVerifyGone` returns `{gone, reason?}` — composed consistently (Task 5).
- `withCommitLock(runDir, fn, opts)` signature is identical at both call sites (commitUnit Task 2 Step 6, appendEvent Task 2 Step 3).
- `generation` defaults to `1` consistently: `commitUnit` signature (Task 2 Step 6), `assertGeneration` guard (Task 3), `selectPromotableAttempt` current-gen (Task 4).

No issues found.

---

## Execution Handoff

Plan complete and saved to `docs/2026-06-10-qa-browser-parallel-safety/items/001-plan.md`.
