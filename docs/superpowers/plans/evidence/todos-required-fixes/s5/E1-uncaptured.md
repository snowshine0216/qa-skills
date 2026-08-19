# E1 — Phase 7 fold after recovery — uncaptured

**What "good" looks like:** error dashboard for a recovered wiki key; Phase 7 is not stuck `paused (cost+trace)` when wiki compiled.

**Capture attempted:** 2026-08-19 09:08 +08

**Why uncaptured:**
- No QPO error / run-dashboard process is listening (checked TCP listen table; nothing on the dashboard ports).
- `http://127.0.0.1:4319/` from the handoff is the customer-defect-triage live page, not the QPO error dashboard, and it is not listening in this session.
- No `BCIN-9122` run tree under `/Users/xuyin/Documents/Repository/qa-skills/output`.
- `cursor-ide-browser` MCP is not available in this session, so a live screenshot could not be taken.

A1 covers the cost `end` contract in `runPhase.costRecovery.test.mjs` (open attempt gets `kind: end` / `lifecycle: close` after successful `runPhaseCli`; spawn pause does not). That does not replace E1.
