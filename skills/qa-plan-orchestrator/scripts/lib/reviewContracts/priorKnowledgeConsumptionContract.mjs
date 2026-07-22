// Capability provenance/consumption contract: enforces that every wiki
// knowledge article retrieved in Phase 0 is dispositioned (applied or
// dismissed-with-reason) in the coverage ledger's
// `## Prior Knowledge Applied` section — trust and consumption are
// orthogonal, so an article can be dismissed but never silently dropped.
// Extracted from qaPlanValidators.mjs (Batch 3B).

import { getSection } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs';
import { extractTableRows } from '../qaPlanGrammar/qaPlanTableGrammar.mjs';

/**
 * Phase 3 hard gate (Fix 2): when wiki knowledge articles were retrieved in
 * Phase 0, the coverage ledger MUST disposition each one in a
 * `## Prior Knowledge Applied` section — one table row per retrieved slug,
 * marked applied (with scenario/candidate refs) or dismissed-with-reason.
 *
 * Trust and consumption are orthogonal: the wiki content stays UNTRUSTED (an
 * article can be dismissed), but consumption is mandatory and auditable — a
 * retrieved article can never be silently dropped. When no articles were
 * retrieved (empty slug list) the gate is inert.
 *
 * @param {string} ledgerContent
 * @param {string[]} wikiSlugs - slugs retrieved in Phase 0 (empty => gate inert)
 * @returns {{ok: boolean, failures: string[], warnings: string[]}}
 */
export function validatePriorKnowledgeApplied(ledgerContent, wikiSlugs = []) {
  const slugs = (Array.isArray(wikiSlugs) ? wikiSlugs : [])
    .map((slug) => String(slug || '').trim())
    .filter(Boolean);
  if (slugs.length === 0) {
    return { ok: true, failures: [], warnings: [] };
  }

  const section = getSection(ledgerContent, '## Prior Knowledge Applied');
  if (!section) {
    return {
      ok: false,
      failures: [
        `## Prior Knowledge Applied section is missing; ${slugs.length} wiki article(s) were retrieved in Phase 0 and each requires a disposition row (applied or dismissed-with-reason).`,
      ],
      warnings: [],
    };
  }

  // A disposition is a table row whose cells mention the slug. Prose mentions
  // outside a row do not count — consumption must be structured and auditable.
  const rowTexts = extractTableRows(section, 2).map((cells) => cells.join(' | ').toLowerCase());
  const missing = slugs.filter((slug) => {
    const needle = slug.toLowerCase();
    return !rowTexts.some((row) => row.includes(needle));
  });

  if (missing.length > 0) {
    return {
      ok: false,
      failures: [
        `## Prior Knowledge Applied is missing a disposition row for: ${missing.join(', ')}. Each retrieved wiki article must be marked applied or dismissed-with-reason.`,
      ],
      warnings: [],
    };
  }

  return { ok: true, failures: [], warnings: [] };
}
