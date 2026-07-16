#!/usr/bin/env node
// Manual, NETWORKED snapshot-refresh command for catalog.json (spec sec 9).
//
// NOT invoked by run-eval.mjs, harness.mjs, any Vitest test, or CI. This is a
// documented placeholder for a future operator-run refresh; it is explicitly
// out of scope for this wave (see benchmarks/sibling-retrieval/README.md).
//
// Intended real shape (not implemented here):
//   1. Resolve Confluence read config via lib/confluence/read-config.mjs.
//   2. searchPages/listChildren/listAttachments/downloadAttachment via
//      lib/confluence/read-client.mjs to refresh row titles/excerpts/
//      attachment metadata for a chosen set of page IDs.
//   3. Re-run gen-xmind-fixtures.mjs equivalents ONLY for attachments whose
//      upstream content actually changed, and re-freeze their
//      xmind_markdown_fixture via the real converter (never hand-edited).
//   4. Overwrite catalog.json rows (titles/excerpts/attachment metadata/
//      page_body_fixture content) -- and ONLY catalog.json / pages/ /
//      attachments/.
//   5. Never touch cases.json. Human relevance judgments (grade 0/1/2 +
//      rationale) are reviewed test data, not derived from a snapshot, and
//      an automated refresh must never overwrite them.
//
// This command intentionally does nothing yet. Running it is a no-op that
// explains why, rather than silently pretending to refresh a network-backed
// snapshot the benchmark does not actually maintain live.
console.log('refresh-snapshot.mjs is a documented placeholder (spec sec 9).')
console.log('It does not talk to Confluence today. See README.md "Regenerating fixtures"')
console.log('for the manual steps to add or change catalog rows and XMind fixtures by hand.')
console.log('It must NEVER be wired into run-eval.mjs, harness.mjs, tests, or CI, and it')
console.log('must never rewrite cases.json human relevance judgments.')
process.exitCode = 0
