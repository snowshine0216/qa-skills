// Pure module: advisory message builder for source skill hooks.
// Each source skill calls this after completion to print next-step guidance.
// Kept in skill dir (not shared facade) — advisory is skill-specific, not consumer API.

/**
 * Build the advisory message printed at the end of a source skill run.
 * @param {string} source - Source skill name
 * @param {string} runKey - Jira issue key (e.g., 'BCIN-2681')
 * @returns {string}
 */
export function buildAdvisoryMessage(source, runKey) {
  return [
    '[strategy-knowledge] New test lessons available.',
    `  Collect: bash skills/strategy-knowledge/scripts/run.sh collect --source ${source} --run ${runKey}`,
    `  Compile: bash skills/strategy-knowledge/scripts/run.sh compile --source ${source} --run ${runKey}`,
  ].join('\n')
}
