// Verdicts on the four synthetic article fixtures (plan 2026-07-16 v5, Item
// 6.2: "validateCapabilityDraft verdicts on the invalid fixtures"). No such
// function is named `validateCapabilityDraft` in the codebase today (grep
// confirms) -- the real equivalent for a parsed-article verdict is the
// production `readCapabilityMatrixArticle` (capabilityArticle.mjs), whose
// {readStatus, diagnostics} shape IS the draft verdict. This module drives
// that real function against each fixture and checks the verdict shape
// matches what the fixture was built to exercise.
import { join } from 'node:path'

// Pure, BENCHMARK-ONLY helper -- not part of production capabilityArticle.mjs.
// Observed gap (not a bug fix, not silently patched into production, per
// task instructions): parseCapabilityMatrixStanzas/readCapabilityMatrixArticle
// do not flag a stanza with no `source:` field as malformed; a stanza with
// `source: null` parses as readStatus:'ok'. This helper proves the gap is at
// least independently detectable at the benchmark layer.
export function stanzaMissingSourceIds(stanzas) {
  return (stanzas || []).filter((s) => !s.source).map((s) => s.id)
}

function gateRow(ok, value, threshold, unit, detail) {
  return { ok, value, threshold, unit, detail }
}

// I/O: reads each of the 4 fixtures via the REAL production
// readCapabilityMatrixArticle and checks its verdict against what that
// fixture was built to exercise. Returns one gate (0 mismatches) plus the
// per-fixture verdicts for the report.
export async function measureArticleFixtureVerdicts(fixturesDir, readCapabilityMatrixArticle) {
  const checks = [
    {
      id: 'valid',
      path: join(fixturesDir, 'valid.md'),
      verify: (v) => v.readStatus === 'ok' && v.diagnostics.length === 0 && v.stanzas.length === 2,
      expect: 'readStatus:ok, no diagnostics, 2 stanzas',
    },
    {
      id: 'overlap-violating',
      path: join(fixturesDir, 'overlap-violating.md'),
      verify: (v) => v.readStatus === 'ok'
        && v.diagnostics.some((d) => d.code === 'CAPABILITY_UNCONFIRMED_OVERLAP')
        && !v.stanzas.some((s) => s.values.includes('middle')),
      expect: 'readStatus:ok, CAPABILITY_UNCONFIRMED_OVERLAP diagnostic, "middle" subtracted from returned stanzas',
    },
    {
      id: 'missing-source-stanza',
      path: join(fixturesDir, 'missing-source-stanza.md'),
      verify: (v) => v.readStatus === 'ok' && stanzaMissingSourceIds(v.stanzas).includes('platform-leg'),
      expect: 'readStatus:ok (production does not flag this today); benchmark-only stanzaMissingSourceIds() independently detects the sourceless stanza',
    },
    {
      id: 'fused-multi-feature',
      path: join(fixturesDir, 'fused-multi-feature.md'),
      verify: (v) => v.readStatus === 'ok' && v.stanzas.length === 1,
      expect: 'readStatus:ok, machine block still parses despite fused narrative below it (the fuse guard, not the parser, is what protects this article -- see fuse_guard_roles gate)',
    },
  ]

  const perFixture = []
  for (const check of checks) {
    const verdict = await readCapabilityMatrixArticle(check.path)
    perFixture.push({ id: check.id, ok: check.verify(verdict), expect: check.expect, readStatus: verdict.readStatus, diagnosticCodes: verdict.diagnostics.map((d) => d.code) })
  }

  const mismatches = perFixture.filter((f) => !f.ok).map((f) => f.id)
  return {
    perFixture,
    gate: gateRow(mismatches.length === 0, mismatches.length, 0, 'fixture verdict mismatches', mismatches),
  }
}
