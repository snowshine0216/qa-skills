import { USAGE_REPORTING_INSTRUCTION } from '../../../../../lib/cost-tracker/usageReportingInstruction.mjs'

export function buildFuseCompilePrompt({
  existingArticle, newRawContent, target, source, runKey, nowIso, targetStatus = 'draft',
}) {
  const statusValue = targetStatus === 'reviewed' ? 'reviewed' : 'draft'
  const crossSource = target.source && target.source !== source
  const historyLine = crossSource
    ? `- source_history: [${JSON.stringify(target.source)}, ${JSON.stringify(source)}]`
    : `- source_history: (omit unless multiple sources contribute; retain existing if present)`

  return `You are a technical wiki editor performing a FUSE pass. There is an existing article AND new raw QA output for the same topic. Produce ONE unified markdown article that REPLACES the existing one.

## Existing article

${existingArticle}

---

## New raw material (source: ${source}/${runKey})

${newRawContent}

---

## Rules

1. Emit ONE complete markdown file (frontmatter + body). No commentary, no fences.
2. Preserve frontmatter \`created_at\` from the existing article exactly.
3. Set frontmatter \`updated_at\` to ${nowIso}.
4. Keep the existing \`title\` unless the fused content genuinely covers a broader topic — if you rewrite the title, keep it concise.
5. Keep frontmatter \`source\` as ${JSON.stringify(target.source || source)}.
6. Set \`tags\` to the UNION of both articles' tags (use the canonical tag registry values).
7. ${historyLine}
8. Body must contain: a summary paragraph, a ## Key Facts section (consolidated, deduplicated, grouped by topic), a ## Related section ([[wikilinks]]), a ## Evidence section (union of source refs).
9. Do NOT drop Key Facts from the existing article. You may rephrase, merge, or reorder — never delete distinctive information.
10. Set \`status: ${statusValue}\`.
11. The target slug is ${JSON.stringify(target.slug)}. Do not change it.

${USAGE_REPORTING_INSTRUCTION}
`
}
