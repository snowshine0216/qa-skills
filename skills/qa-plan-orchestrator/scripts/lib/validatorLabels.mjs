// Single source of truth for converting human-readable validator labels
// (e.g. 'phase4a journey synthesis table') into snake_case identifiers
// (e.g. 'phase4a_journey_synthesis_table') used as keys in the
// post-validation record AND in enhancementHints.mjs. The two consumers
// MUST stay byte-identical or the retry loop loses enhancement-hint signal.
export function toSnakeCase(label) {
  return String(label).trim().toLowerCase().replace(/\s+/g, '_')
}
