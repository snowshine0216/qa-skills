// skills/qa-browser-test/scripts/lib/run-reporting/finalReportSummaryCounts.mjs
// The final report's Total/Pass/Fail/Blocked summary block.
//
// Its own module rather than a helper inside finalReportScenarios.mjs, which would have been
// the obvious home: that module already reaches back into finalReportBuilder.mjs via a lazy
// `await import`, so having the builder import it statically closes a cycle the ratchet
// (rightly) rejects.

// Pure: the report's summary block. Unsupported and Conditional appear ONLY when non-zero,
// so an ordinary run reads exactly as it did before. Both are real, distinct outcomes rather
// than shades of Blocked: `unsupported` is "no retry of this unit can ever succeed here"
// (#469), and `conditional` is a canary that correctly never activated because its master
// never passed — which the pilot folded into "Blocked: 14" with an executor-crash guess
// attached (#470). Lives here rather than in finalReportBuilder because this module already
// owns the tally these lines render.
export function renderSummaryCounts(summary) {
  return [
    `Total: ${summary.total}`,
    `Pass: ${summary.pass}`,
    `Fail: ${summary.fail}`,
    `Blocked: ${summary.blocked}`,
    summary.unsupported ? `Unsupported: ${summary.unsupported}` : null,
    summary.conditional ? `Conditional (never unlocked): ${summary.conditional}` : null,
    summary.out_of_scope ? `Out of scope: ${summary.out_of_scope}` : null,
  ].filter(Boolean).join('\n')
}
