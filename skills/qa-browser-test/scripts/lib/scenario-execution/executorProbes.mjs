// skills/qa-browser-test/scripts/lib/scenario-execution/executorProbes.mjs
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

// Pure: the Phase-2 in-place persistence probe block (§6.8). Instructs the executor to exercise
// the dirty-flag / persistence path on an isolated scratch object — NEVER the canonical dashboard.
// Gated: injected into the prompt only when persistenceProbeEnabled && scenarioPersists(scenario).
export function renderPersistenceProbeBlock() {
  return `## In-place persistence probe (Phase-2 — dirty-flag / persistence path)

**Isolation invariant:** NEVER Save the canonical dashboard object. Only Save-As/direct-Save the
scratch copy. Do not save the canonical object at any point during this probe.

**Ordering (§6.8):**

1. **Record dirty state** before Save-As: note the current unsaved change indicator.
2. **Save-As a scratch copy** named as instructed (supplied by the orchestrator). This takes the
   \`Save-As\` path (different from the direct-save path) and displaces the editor onto the copy.
3. **Direct-Save the scratch** via the **File menu → real-click "Save"** item. Do NOT use Ctrl+S
   or JS-click — they are known to be unreliable (see repo memory). Verify the dirty flag cleared
   on the scratch after saving.
4. **Reload the scratch** (navigate to its \`/edit\` URL) and assert: (a) the change persisted and
   (b) the dirty flag is absent on reopen.
5. **Delete the scratch** object from the Library to keep the environment clean.
6. **Reload the canonical \`/edit\` URL** to restore the editor to the original dashboard before
   continuing. The canonical object must be unchanged.

If any step fails, report it as a product-defect candidate (report-only; do not STOP the scenario).`
}

// Pure: render the C1 invariant assertions block for the executor prompt (§6.7).
// Lists each bound invariant, its runtime predicate, and instructs: compute the
// predicate from post-operation facts → if it holds, verify the invariant → on
// violation, capture a product-defect candidate carrying inv_id. Empty list → ''.
export function renderInvariantAssertionsBlock(boundInvariants) {
  const invs = boundInvariants ?? []
  if (invs.length === 0) return ''

  const lines = invs.map((inv, i) =>
    `${i + 1}. **inv_id:** \`${inv.inv_id}\`\n` +
    `   **Invariant:** ${inv.invariant_text}\n` +
    `   **Gate predicate:** \`${inv.runtime_predicate}\``,
  )

  return `## C1 — Invariant assertions (runtime-gated)

For each bound invariant below:
1. **Compute the runtime predicate** from post-operation observed facts.
   - \`always\` → always holds.
   - \`co_copied\` → holds only when a compatible grid was co-copied to the destination (\`co_copied=true\`).
   - \`group_not_lone\` → holds only when the copy/move was a Group operation.
2. **If the predicate holds:** verify the invariant text. On violation, capture a **product-defect candidate** carrying \`inv_id\`, \`source:"invariant"\` (report-only; do not STOP the scenario).
3. **If the predicate does NOT hold:** record intent-only (no assertion, no defect). This is expected — the gate prevents false defects on documented-correct behavior (lone-selector born-un-targeted).

**Bound invariants:**

${lines.join('\n\n')}`
}

// Pure: derive whether a scenario exercises the dirty-flag / persistence path.
// Returns true iff any step action or expected_result mentions a save-related verb.
const SAVE = /\b(save|save\s*as|direct[- ]?save|persist|ctrl\+s)\b/i

export function scenarioPersists(scenario) {
  return (scenario?.steps || []).some(s => SAVE.test(`${s?.action ?? ''} ${s?.expected_result ?? ''}`))
}
