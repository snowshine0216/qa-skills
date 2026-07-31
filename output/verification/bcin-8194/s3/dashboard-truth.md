# Stage 3 dashboard truth evidence

Captured 2026-07-31 from the synthetic run at:

`output/verification/bcin-8194/s3/fixture-root/output/qa-plan-orchestrator/BCIN-8194/runs/synthetic-s3`

Server command (the main root must be absolute):

```text
node tools/run-dashboard/server.mjs --port 0 --main-root /Users/xuyin/.codex/worktrees/cbeb/qa-skills/output/verification/bcin-8194/s3/fixture-root
```

Run URL:

```text
http://127.0.0.1:<port>/#qa-plan-orchestrator/BCIN-8194/synthetic-s3
```

## Eyeball assertions

- Phase 4c lists `coverage_preservation_audit_phase4c_r1.json` as an output, with 168 bytes and SHA-256 `ec2f4441f7d3a5d96e4ea7c99291007bf8c42be6fb9bbec8d1fe94b5e7768bdd`.
- Phase 0 lists failed step `ux_preflight` in red and retains `missing_capture: Figma capture was required but unavailable`.
- The run record says provisional decision `fired — figma-pending`; this is distinct from flag presence.
- Flag values show `--as-of=2026-07-19`, `--exclude-defects=true`, and `--figma-url=[redacted]`. No URL value crosses the dashboard boundary.
- Priority-budget diagnostic shows candidates 122, compressed 119, budget 147, band pass, and the formula.
- The Phase 6 advisory `Manual evidence remains advisory after all blocking validators pass.` remains visible despite non-blocking completion.
- Task state remains intentionally stale at `phase_6_quality_refactor`; the newer terminal trace wins and the effective phase is `phase7`, lifecycle `fail`, with `phase-7 refuses promotion`.
- Fetching the material sidecar returns HTTP 200, `text/plain; charset=utf-8`, matching SHA-256, and exactly one raw `x-content-type-options: nosniff` header from the application server.

## Reduced API excerpt

```json
{
  "source": "recomputed_absent",
  "phase_state": {
    "task_current_phase": "phase_6_quality_refactor",
    "effective_phase": "phase7",
    "source": "terminal_trace",
    "terminal_trace": {
      "stage": "phase7",
      "attempt": 1,
      "lifecycle": "fail",
      "ts": "2026-07-31T10:28:00.000Z",
      "error": "phase-7 refuses promotion"
    }
  },
  "provisional": {
    "fired": true,
    "markers": [{ "kind": "figma-pending", "created_at": "2026-07-31T10:03:00.000Z" }]
  },
  "flag_values": [
    { "flag": "--as-of", "value": "2026-07-19" },
    { "flag": "--exclude-defects", "value": true },
    { "flag": "--figma-url", "value": "[redacted]" }
  ],
  "failed_step": {
    "step": "ux_preflight",
    "status": "failed",
    "outcome_code": "missing_capture",
    "sample_reason": "missing_capture: Figma capture was required but unavailable"
  }
}
```

## Raw material response

```text
HTTP/1.1 200 OK
content-type: text/plain; charset=utf-8
x-content-type-options: nosniff
content-length: 168
x-artifact-sha256: ec2f4441f7d3a5d96e4ea7c99291007bf8c42be6fb9bbec8d1fe94b5e7768bdd
cache-control: no-store
```

The earlier duplicated header could not be reproduced at the application boundary. The server has one header write and its socket-level `rawHeaders` test sees one entry; removing it would weaken direct localhost serving. Any duplicate seen through the preview path is therefore proxy-layer behavior and remains outside this server response seam.

## Automated verification

- Code-size ratchets: 2 files / 29 tests passed. The touched `phaseTrace.mjs` and `postValidatePhase5a.mjs` modules are each exactly 200 lines.
- Focused Stage 3 gate: 53 files / 1,138 tests passed.
- Full repository gate: 1,349 Vitest files passed and 1 skipped; 16,501 tests passed and 12 skipped; 12 isolation suites passed; 133 Bats tests passed with 2 skipped; 13 cleanup checks passed.
- Independent P0/P1 re-review: clean after the four producer-state and artifact-attribution findings were fixed in TDD order.
- `git diff --check`: clean.
