// Prompt lines for QBT + nested strategy-test cost snapshots. Available vs
// skipped-knowledge_save cases are labeled separately so a missing nested
// report cannot be read as billed browser time.

export function formatCostReportPromptLines({
  qbtCostJson,
  qbtCostMd,
  strategyTestCostReport,
  strategyTestRunDir,
  costReportAvailable,
}) {
  const qbtLines = [
    `- \`${qbtCostJson}\` — admitted QBT cost snapshot (copy Cost Summary from this; do not recompute)`,
    `- \`${qbtCostMd}\` — already-written cost snapshot markdown`,
  ]
  const costReportEntry = costReportAvailable
    ? [
        ...qbtLines,
        `- \`${strategyTestCostReport}\` — nested strategy-test / knowledge-session cost (secondary; not billed browser time)`,
        `- \`${strategyTestRunDir}/cost_report.md\` — nested knowledge-session cost summary`,
      ].join('\n')
    : [
        ...qbtLines,
        '- (cost_report.json unavailable — knowledge_save was skipped; nested knowledge-session only)',
      ].join('\n')
  const costReportRef = costReportAvailable
    ? '- Nested knowledge-session cost is secondary and not billed browser time'
    : '- (strategy-test cost report not available — copy Cost Summary from the QBT snapshot)'
  return { costReportEntry, costReportRef }
}
