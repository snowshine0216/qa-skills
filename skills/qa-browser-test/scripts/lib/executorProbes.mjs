// skills/qa-browser-test/scripts/lib/executorProbes.mjs
// Pure renderers for the Phase-1 C3 error-channel read loop and the simple C2 adversarial
// probes injected into the Stage-6 executor prompt under a flag. No I/O. (§6.4 / §6.5.)

// Pure: the C3 console/network read loop. Reality (verified): there is NO console/network
// `--clear` — only a ts high-water-mark. Record watermark -> act -> read entries with
// ts > watermark via the structured page.on path; cross-channel dups collapse downstream.
export function renderC3ReadLoopBlock() {
  return `## C3 — Error-channel capture (record runtime console/network errors)

For each scenario step that performs an action:
1. **Record a \`ts\` watermark** before the action (capture the current count of console/network
   events). There is **no console/network \`--clear\`** in playwright-cli — use the watermark only.
2. **Perform the action.**
3. **Read** console errors + network entries that arrived after the watermark, via the structured
   \`page.on('console'|'pageerror'|'requestfinished'|'requestfailed')\` capture (NOT CLI text-parsing).
4. Emit any surviving error as a **product-defect candidate** (report-only; never STOP here).
   A console JS exception → \`source: "console"\`; a network \`status>=400\` or refused request →
   \`source: "network"\`. Do not dedup during capture — dedup happens only at Stage 8/9 triage.`
}

// Pure: the simple C2 adversarial probes (no oracle needed). Known-gaps split: keep the
// affordance suppression, remove the global "confirm and STOP".
export function renderC2ProbesBlock() {
  return `## C2 — Simple adversarial probes (run after the scenario's primary operation)

- **Undo / redo then assert restore** (→ defect 5987): after the operation, Undo then Redo and
  assert the dashboard is fully restored to the pre-operation state. A mismatch is a candidate.
- **Residual sweep of the source** (→ defects 5989 / 5988): after a move/delete, sweep the SOURCE
  location and assert no residual copy of the moved/deleted object remains.
- **Config-dialog survival** (→ config half of defect 5982): open the copied widget's config dialog
  and assert it opens AND saves without error.

**Known-gaps handling (split):** KEEP the affordance suppression — if the operation matches a
catalogued Known Product Gap, run only that gap's \`confirm_hint\` check. REMOVE the global
"confirm and STOP": after confirming a gap, continue the C2 probes above; do not halt the scenario.`
}
