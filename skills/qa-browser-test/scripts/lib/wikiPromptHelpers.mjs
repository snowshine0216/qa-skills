// Pure shared helpers for embedding wiki knowledge markers and preflight
// stanzas into subagent prompts.
//
// Imported by scenarioRunner.mjs, testPlanBuilder.mjs, depClassifierBuilder.mjs.

// Pure: parse article count from a formatted wiki knowledge artifact string.
// The _formatWikiKnowledgeArtifact function embeds "**Articles loaded**: N".
export function countWikiArticles(wikiText) {
  if (!wikiText) return 0
  const match = wikiText.match(/\*\*Articles loaded\*\*:\s*(\d+)/)
  return match ? parseInt(match[1], 10) : 0
}

// Pure: build the WIKI_INJECTED marker comment (machine-readable contract tag).
export function wikiMarker(articleCount) {
  return `<!-- WIKI_INJECTED: ${articleCount} articles -->`
}

// Pure: build the simplified preflight block for non-executor agents
// (test planner, dep classifier, reviewer). Steps 1-3 only.
export function simplePreflight() {
  return `## Preflight (do this first)

1. Grep your prompt for \`<!-- WIKI_INJECTED:\`. If absent, STOP and output:
   \`ABORT: Missing WIKI_INJECTED marker. Prompt was paraphrased. Do not continue.\`
2. Parse the integer after \`WIKI_INJECTED:\`. Log: \`Preflight OK — N articles loaded\`.
3. Proceed with the task.`
}
