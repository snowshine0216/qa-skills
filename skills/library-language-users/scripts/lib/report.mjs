// skills/library-language-users/scripts/lib/report.mjs
export function renderReport(runId, results) {
  const header =
    `# library-language-users — ${runId}\n\n` +
    `| Base | Language | User | User status | My Language | Note |\n` +
    `|---|---|---|---|---|---|\n`
  const rows = results
    .map(
      (r) =>
        `| ${r.base} | ${r.languageStatus} | ${r.username ?? '-'} | ${r.userStatus} | ${r.langSet} | ${r.note ?? ''} |`,
    )
    .join('\n')
  return header + rows + '\n'
}
