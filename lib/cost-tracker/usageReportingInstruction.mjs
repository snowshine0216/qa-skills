// Shared: the literal instruction every subagent prompt appends so the
// ## Usage block exists in the subagent's output file. collectUsageReports
// parses the block; estimateTokensFromText falls back when it's missing.

export const USAGE_REPORTING_INSTRUCTION = `## Usage reporting (REQUIRED)

At the very end of your output, append a level-2 \`## Usage\` section with your token counts. Example:

\`\`\`
## Usage

- input_tokens: 0
- output_tokens: 0
- cache_read_tokens: 0
- cache_creation_tokens: 0
\`\`\`

If a number is not available, record it as 0. Do not omit the section — the cost tracker relies on it to reconcile usage.`
