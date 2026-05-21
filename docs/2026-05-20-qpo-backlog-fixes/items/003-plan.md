# Item 003 — Implementation plan

## Files touched

- `skills/qa-plan-orchestrator/scripts/lib/journeySync.mjs` — add `groupStaleChainTitlesByRow(content)` helper that wraps `findStaleChainTitles` and returns `[{ rowIndex, journey_name, staleSegments: [...] }]`.
- `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs` — switch `validateJourneySynthesisTablePreservation` to use the grouped helper and format one failure per row.
- `skills/qa-plan-orchestrator/scripts/test/journeySync.test.mjs` — add direct tests for the new helper.
- `skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs` — update existing G5 tests' assertions (one failure per row not per segment) and add new grouped-format tests.

## Steps

1. **journeySync.mjs**: add a new exported function:
   ```js
   export function groupStaleChainTitlesByRow(content) {
     const sectionRows = parseJstRows(extractJstSection(content));
     const stale = findStaleChainTitles(content);
     const byIndex = new Map();
     for (const entry of stale) {
       if (!byIndex.has(entry.rowIndex)) {
         byIndex.set(entry.rowIndex, {
           rowIndex: entry.rowIndex,
           journey_name: sectionRows[entry.rowIndex]?.journey_name ?? '',
           staleSegments: [],
         });
       }
       byIndex.get(entry.rowIndex).staleSegments.push({
         chainKind: entry.chainKind,
         missingTitle: entry.missingTitle,
         suggestion: entry.suggestion,
       });
     }
     return [...byIndex.values()].sort((a, b) => a.rowIndex - b.rowIndex);
   }
   ```
   Both `extractJstSection` and `parseJstRows` are already module-private; export `parseJstRows` only if it makes external use cleaner — otherwise reuse internally as `parseJstRows` is already used.
2. **qaPlanValidators.mjs**: in `validateJourneySynthesisTablePreservation`, replace the loop with a call to the grouped helper and emit one human-readable failure per row:
   ```js
   for (const row of groupStaleChainTitlesByRow(afterContent)) {
     const segs = row.staleSegments
       .map((s) => {
         const hint = s.suggestion ? ` — did you mean "${s.suggestion}"?` : ' — no close match found';
         return `  - ${s.chainKind}: "${s.missingTitle}"${hint}`;
       })
       .join('\n');
     failures.push(`Journey Synthesis Table row ${row.rowIndex + 1} ("${row.journey_name}") has ${row.staleSegments.length} stale chain reference${row.staleSegments.length === 1 ? '' : 's'}:\n${segs}`);
   }
   ```
3. **Tests**: keep existing tests passing — adjust the two G5 assertions that did `failures.some((f) => f.includes('Open subscription blade'))` etc. to verify the new shape (single failure with substring + new "no close match found" suffix). Add two new tests for grouping (one-row-multi-segment and two-rows).

## Verification

- `npm test` exits 0.

## Adversarial check

A draft with TWO stale rows × 3 segments each (6 total stale segments) must emit exactly 2 failures, each listing 3 segments under its journey name.
