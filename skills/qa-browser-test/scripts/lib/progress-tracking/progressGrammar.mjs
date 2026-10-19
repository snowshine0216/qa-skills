// Pure structural grammar shared by parsing and the credential-safe projection.
// H4+ headings, indented fields and arbitrary bold prose stay in their field.
export const V1_SECTION_KEYS = ['Status', 'Uses', 'Steps', 'Expected', 'Notes']
export const V2_SECTION_KEYS = ['Status', 'Uses', 'Coverage depth', 'Fixture', 'Depends on', 'Setup', 'Checks', 'Expected', 'Notes']
export const V1_HEADER_RE = /^### (scenario-\d+) — (.+?)(?:\s*\((P[123])\))?\s*$/
// V2 execution-unit IDs are single whitespace-free tokens, unlike v1 IDs.
export const V2_HEADER_RE = /^### (\S+) — (.+)$/
// Re-exported by parseTestProgress for its existing v2-manifest guards.
export const V2_MARKER_RE = /coverage_contract_version:\s*2\b/

// Fenced examples may quote field headers, anchors and H2/H3 headings.
export function isFenceDelimiter(line) {
  return /^\s*(?:```|~~~)/.test(line)
}

export function isBlockTerminator(line) {
  // H2/H3 also terminate the last scenario before appended execution logs.
  return /^#{2,3}\s/.test(line)
}

export function isSectionHeader(line, keys = V1_SECTION_KEYS) {
  return keys.find((key) => line.startsWith(`**${key}:**`)) || null
}
