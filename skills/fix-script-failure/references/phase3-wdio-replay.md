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
