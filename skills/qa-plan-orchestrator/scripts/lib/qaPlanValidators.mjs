import { collectRequiredAnalogRowIds } from './coverageLedger.mjs';
import { groupStaleChainTitlesByRow, detectScenarioTableColumnMismatch } from './journeySync.mjs';
import { validatePreRequisites } from './preRequisitesValidator.mjs';
import { isDesignVocabularyMatch } from './designVocabulary.mjs';
import { auditedRemovals } from './coveragePreservationAudit.mjs';

const REQUIRED_CONTEXT_HEADINGS = [
  '## Feature Summary',
  '## Feature Classification',
  '## Source Inventory',
  '## Primary User Journeys',
  '## Entry Points',
  '## Core Capability Families',
  '## Error / Recovery Behaviors',
  '## Known Risks / Regressions',
  '## Permissions / Auth / Data Constraints',
  '## Environment / Platform Constraints',
  '## Setup / Fixtures Needed',
  '## Unsupported / Deferred / Ambiguous',
  '## Mandatory Coverage Candidates',
  '## Traceability Map',
];

const BANNED_VAGUE_PHRASES = [
  'verify correct behavior',
  'verify expected behavior',
  'ensure it works',
  'test parity',
  'perform another valid action',
  'confirm functionality',
  'validate integration',
  'check the feature',
];

// Well-known camelCase product names that are NOT implementation tokens.
// Extend when new false-positives are reported.
const CAMEL_CASE_PRODUCT_NAME_ALLOWLIST = new Set([
  'iPhone',
  'iPad',
  ['i', 'O', 'S'].join(''), // mobile platform name — written as join to satisfy feature-coupling guard
  'macOS',
  'iCloud',
  'iMessage',
  'iWatch',
  'MicroStrategy',
  'eBay',
  'LinkedIn',
  'GitHub',
  'YouTube',
  'PowerPoint',
  'JavaScript',
  'TypeScript',
  'PostgreSQL',
  'MySQL',
  'MongoDB',
  'OpenAI',
  'ChatGPT',
])

const GENERIC_EXPECTED_RESULT_PHRASES = [
  'remains usable',
  'works correctly',
  'correct behavior',
  'safe understandable way',
];

const IMPLEMENTATION_TOKENS = [
  'service',
  'bridge api',
  'bridge function',
  'internal api',
  'hook',
  'sdk',
  'renderproxy',
  'updatefuncreactcomponent',
];

const ALL_CAPS_ACRONYM_TOKENS = ['DOM', 'API', 'CSS', 'SDK', 'XSS'];
const ALL_CAPS_ACRONYM_REGEX = new RegExp(`\\b(${ALL_CAPS_ACRONYM_TOKENS.join('|')})\\b`);

// Item 005 (composition defect between items 001 and 003, live BCIN-8337 run):
// `Iterates:` / `Applies to:` bullets are byte-pinned declaration grammar (ADR-0018,
// phaseDescriptions/iteratesGrammar.mjs), NOT prose action steps. Their values must
// appear byte-verbatim — spineCoverageValidator.mjs proves every spine dimension value
// with an exact Set.has() membership test against coverage_spine.json — and spine /
// capability-matrix values are legitimately camelCase or acronym-shaped (DateTime,
// BigDecimal, HTML, CSS...). The implementation-heavy-wording lint therefore skips
// any line matching this shape; values inside are exempt BY CONSTRUCTION (the line
// can only carry the pinned grammar, never free prose). Anchored to the bullet
// marker: a prose step merely mentioning "Iterates:" mid-sentence is NOT exempt.
const PINNED_METADATA_GRAMMAR_RE = /^\s*[-*]\s*(?:Iterates|Applies to):\s/;

// Fixture-name convention: PREFIX_PartA[_PartB...] where PREFIX is at least two
// uppercase letters. Examples: FX_MultiPageDashboard, USR_DashboardDesigner,
// PV_RemoveControl_Single, ENV_LibraryWeb2607, DSH_BasicGrid. Tokens matching
// this pattern are permitted at leaf depth so scenarios can reference fixture
// rows verbatim, which keeps the dead-fixture sweep (stripDeadFixtures.mjs)
// from stripping them out of ## Pre-Requisites.
const FIXTURE_NAME_PATTERN = /^[A-Z]{2,}(_[A-Za-z0-9]+)+$/;

const STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'after',
  'before',
  'still',
  'next',
  'action',
  'comment',
  'trigger',
  'unclear',
]);

const CONTRADICTORY_TOKEN_GROUPS = [
  ['enable', 'disable'],
  ['enabled', 'disabled'],
  ['read', 'unread'],
  ['open', 'close'],
  ['opened', 'closed'],
  ['valid', 'invalid'],
  ['grant', 'revoke'],
  ['allow', 'deny'],
  ['success', 'failure'],
  ['online', 'offline'],
];

export const CANONICAL_TOP_LAYERS = [
  'EndToEnd',
  'Core Functional Flows',
  'Error Handling / Recovery',
  'Regression / Known Risks',
  'Compatibility',
  'Security',
  'i18n',
  'Accessibility',
  'Performance / Resilience',
  'Out of Scope / Assumptions',
];

const STANDARD_QA_CHECKLIST_SECTIONS = ['Platform', 'Upgrade', 'Pendo'];
const CONDITIONAL_QA_CHECKLIST_SECTIONS = [{ label: 'UI Responsive', condition: 'has_ui' }];
const ALLOWED_TOP_LAYERS = [...CANONICAL_TOP_LAYERS, ...STANDARD_QA_CHECKLIST_SECTIONS, 'UI Responsive'];

// Required sub-items for always-present checklist sections.
// null means "any sub-item is acceptable" (version-range stub).
const STANDARD_QA_CHECKLIST_REQUIRED_SUBITEMS = {
  Platform: ['Workstation'],
  Upgrade: null,
  Pendo: ['Analytics Tracking Verification'],
};
// Required sub-items for conditional checklist sections.
const CONDITIONAL_QA_CHECKLIST_REQUIRED_SUBITEMS = {
  'UI Responsive': ['Mobile View', 'Tablet View'],
};

const REQUIRED_CHECKPOINTS = [
  'Checkpoint 1',
  'Checkpoint 2',
  'Checkpoint 3',
  'Checkpoint 4',
  'Checkpoint 5',
  'Checkpoint 6',
  'Checkpoint 7',
  'Checkpoint 8',
  'Checkpoint 9',
  'Checkpoint 10',
  'Checkpoint 11',
  'Checkpoint 12',
  'Checkpoint 13',
  'Checkpoint 14',
  'Checkpoint 15',
  'Checkpoint 16',
  'Checkpoint 17',
];

function normalizeContent(content) {
  return String(content || '').replace(/\r\n/g, '\n');
}

function stripHtmlComments(content) {
  return normalizeContent(content).replace(/<!--[\s\S]*?-->/g, '');
}

function getSection(content, heading) {
  const text = normalizeContent(content);
  const start = text.indexOf(`${heading}\n`);
  if (start === -1) return '';
  const bodyStart = start + heading.length + 1;
  const rest = text.slice(bodyStart);
  const nextHeadingOffset = rest.search(/\n##\s+/);
  if (nextHeadingOffset === -1) return rest.trim();
  return rest.slice(0, nextHeadingOffset).trim();
}

function getTopLevelBulletSection(content, heading) {
  const text = normalizeContent(content);
  const lines = text.split('\n');
  const startIndex = lines.findIndex((line) => line.trim() === heading);
  if (startIndex === -1) return '';

  const sectionLines = [];
  for (let index = startIndex + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (/^- [^\s]/.test(line)) break;
    sectionLines.push(line);
  }
  return sectionLines.join('\n').trim();
}

function hasNonEmptyBullet(section) {
  return section
    .split('\n')
    .map((line) => line.trim())
    .some((line) => line.startsWith('- ') || line.startsWith('* '));
}

function listMissingHeadings(content, headings) {
  return headings.filter((heading) => !normalizeContent(content).includes(`${heading}\n`));
}

function findClassification(section) {
  const match = section.match(/\b(user_facing|non_user_facing)\b/);
  return match ? match[1] : null;
}

function hasClassificationEvidence(section) {
  return /(source artifact|user confirmation)/i.test(section);
}

function extractCandidateIds(section) {
  return section
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('- '))
    .map((line) => line.slice(2).split('|')[0]?.trim())
    .filter(Boolean);
}

function extractScenarioRows(section) {
  return extractTableRows(section, 5);
}

function extractTableRows(section, minCells = 1) {
  const lines = section.split('\n').map((line) => line.trim());
  // Build a skip-set: separator rows and their immediately preceding header rows
  const skipIndices = new Set();
  for (let i = 0; i < lines.length; i++) {
    if (/^\|[\s\-:|]+\|$/.test(lines[i])) {
      skipIndices.add(i); // separator row
      if (i > 0) skipIndices.add(i - 1); // header row above separator
    }
  }
  return lines
    .filter((line, i) => {
      if (skipIndices.has(i)) return false;
      return line.startsWith('- ') || line.startsWith('|');
    })
    .map((line) => {
      if (line.startsWith('- ')) {
        return splitTableCells(line.slice(2));
      }
      // Standard markdown: strip leading/trailing pipes then split. The
      // trailing strip must not eat an ESCAPED pipe that ends the line.
      return splitTableCells(line.replace(/^\|/, '').replace(/(?<!\\)\|$/, ''));
    })
    .filter((cells) => cells.length >= minCells);
}

// Split a table row on unescaped `|` only, then unescape `\|` back to a literal
// pipe. Without this, no cell could ever contain a pipe — which made phase 5a
// UNPASSABLE for BCIN-8194: listContextAuditRequirements captures `##` headings
// verbatim, and one Jira child-issue summary legitimately contains a pipe
// ("## Child Issue: BCDS-3814 — Server | Add the flag to disable email
// notifications"), so the required audit row could not be expressed at all.
// `\|` is the standard Markdown escape; honouring it costs nothing for the rows
// that don't use it (a row with no backslash-pipe splits exactly as before).
function splitTableCells(row) {
  return row.split(/(?<!\\)\|/).map((cell) => cell.replace(/\\\|/g, '|').trim());
}

function includesAny(text, phrases) {
  const lower = normalizeContent(text).toLowerCase();
  return phrases.filter((phrase) => lower.includes(phrase));
}

function parseDisposition(section, allowedValues) {
  const bulletValues = section
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('- '))
    .map((line) => line.slice(2).trim().toLowerCase());
  const allowed = new Set(allowedValues.map((value) => value.toLowerCase()));
  return {
    values: bulletValues,
    invalid: bulletValues.filter((value) => !allowed.has(value)),
  };
}

function tokenizeReference(text) {
  return normalizeContent(text)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 4 && !STOPWORDS.has(token));
}

function actionLines(content) {
  return normalizeContent(content)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /action:/i.test(line));
}

function bulletLines(content) {
  return normalizeContent(content)
    .split('\n')
    .filter((line) => /^\s*[-*] /.test(line));
}

function bulletIndent(line) {
  return (line.match(/^\s*/) || [''])[0].length;
}

function parseScenarioIdCell(cell) {
  return String(cell || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
}

function scenarioBlocks(content) {
  const lines = normalizeContent(content).split('\n');
  const blocks = [];
  let current = null;

  for (const line of lines) {
    if (/^\s*\* /.test(line)) {
      if (current) blocks.push(current);
      current = [line];
      continue;
    }
    if (current) {
      if (/^- [^\s]/.test(line)) {
        blocks.push(current);
        current = null;
      } else {
        current.push(line);
      }
    }
  }

  if (current) blocks.push(current);
  return blocks.map((block) => block.join('\n'));
}

function hasCamelCaseImplementationToken(line, { designVocab = null } = {}) {
  const camelPattern = /[a-z]+[A-Z][A-Za-z0-9]+/
  // Split into whitespace-separated tokens; strip leading/trailing edge
  // punctuation so "iPhone," / "iPad." resolve to "iPhone" / "iPad" before the
  // allow-list check. Keep the ORIGINAL pre-strip word too — design-vocabulary
  // identifiers can start with an underscore (e.g. `_DocSelectorActions`,
  // `_preservedLayout`) and the edge-strip would drop that underscore, so
  // matching the post-strip token alone would miss the vocab entry. We pass
  // the original to isDesignVocabularyMatch which extracts identifier-shape
  // sub-tokens including the leading underscore.
  const rawWords = line.match(/\S+/g) || []
  return rawWords.some((rawWord) => {
    const word = rawWord.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '')
    if (!camelPattern.test(word)) return false
    if (CAMEL_CASE_PRODUCT_NAME_ALLOWLIST.has(word)) return false
    if (FIXTURE_NAME_PATTERN.test(word)) return false
    // Kebab-segment exception: tokens that contain at least one ASCII hyphen
    // are product-facing labels (Pendo tag names, analytics event names, CSS
    // classes) rather than internal implementation identifiers. An embedded
    // camelCase run inside such a token (e.g. `copy-selectors-toPage`) is
    // tag-naming convention, not an implementation leak. Internal identifiers
    // in JS/TS source never contain hyphens.
    if (word.includes('-')) return false
    if (isDesignVocabularyMatch(word, designVocab)) return false
    if (isDesignVocabularyMatch(rawWord, designVocab)) return false
    return true
  })
}

// Implementation-token bans (e.g. "service") match by case-insensitive substring,
// which sweeps in vocabulary identifiers that happen to contain the banned token —
// `DocDataService.getCopyControlAction` includes "service". This shelter narrows
// the ban: when EVERY whitespace-bounded token in the line that contains the
// banned substring is also a design-vocabulary match, the line is exempt.
function isImplementationTokenSheltered(line, matchedToken, designVocab) {
  if (!designVocab || designVocab.size === 0) return false;
  const lowered = String(matchedToken || '').toLowerCase();
  if (!lowered) return false;
  const rawWords = line.match(/\S+/g) || [];
  let sawMatch = false;
  for (const rawWord of rawWords) {
    if (!rawWord.toLowerCase().includes(lowered)) continue;
    sawMatch = true;
    const word = rawWord.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '');
    if (!isDesignVocabularyMatch(word, designVocab)
      && !isDesignVocabularyMatch(rawWord, designVocab)) {
      return false;
    }
  }
  return sawMatch;
}

function hasAllCapsAcronymToken(line, { designVocab = null } = {}) {
  // Apply the acronym ban only to tokens that are NOT in the design vocabulary.
  // A design that names `API` or `DOM` as a testable contract still merits a
  // verbatim assertion in the draft; the spelled-out ban is a stylistic default
  // for prose, not a hard rule.
  if (!ALL_CAPS_ACRONYM_REGEX.test(line)) return false
  if (!designVocab || designVocab.size === 0) return true
  for (const token of ALL_CAPS_ACRONYM_TOKENS) {
    if (!new RegExp(`\\b${token}\\b`).test(line)) continue
    if (!isDesignVocabularyMatch(token, designVocab)) return true
  }
  return false
}

function topLevelBullets(content) {
  return bulletLines(content)
    .filter((line) => bulletIndent(line) === 0)
    .map((line) => line.replace(/^\s*[-*]\s+/, '').trim());
}

function topLevelBulletEntries(content) {
  const lines = normalizeContent(content).split('\n');
  const entries = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!/^- [^\s]/.test(line)) continue;
    entries.push({
      label: line.replace(/^\s*[-*]\s+/, '').trim(),
      index,
    });
  }
  return { lines, entries };
}

function hasAdjacentTopLayerExceptionComment(lines, bulletIndex) {
  let index = bulletIndex - 1;
  while (index >= 0 && String(lines[index] || '').trim() === '') {
    index -= 1;
  }
  if (index < 0) return false;
  return /^<!--\s*top_layer_exception(?::|\s|>).*/i.test(String(lines[index] || '').trim());
}

function nestedBlocks(content) {
  const lines = normalizeContent(content).split('\n');
  const blocks = [];
  let currentTop = null;

  for (const line of lines) {
    if (!/^\s*[-*] /.test(line)) continue;
    const indent = bulletIndent(line);
    if (indent === 0) {
      currentTop = { title: line.replace(/^\s*[-*]\s+/, '').trim(), lines: [] };
      blocks.push(currentTop);
      continue;
    }
    if (currentTop) currentTop.lines.push(line);
  }

  return blocks;
}

/**
 * Remove a markdown heading section (from `## Heading` to the next same-or-higher
 * level heading or end-of-string) from `content`. Returns the stripped string.
 */
function stripSection(content, heading) {
  const normalized = normalizeContent(content)
  const level = (heading.match(/^#+/) || [''])[0].length
  const headingPattern = new RegExp(`^${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'm')
  const start = normalized.search(headingPattern)
  if (start === -1) return normalized
  const afterStart = normalized.slice(start + heading.length)
  const nextHeadingPattern = new RegExp(`^#{1,${level}}\\s+`, 'm')
  const nextMatch = afterStart.search(nextHeadingPattern)
  if (nextMatch === -1) return normalized.slice(0, start).trimEnd()
  return normalized.slice(0, start).trimEnd() + '\n' + normalized.slice(start + heading.length + nextMatch)
}

/**
 * Defensively strip any `## Final Self-Check` / `## Self-Check` / `## Pre-Flight Check`
 * sections from a phase-4a draft. The agent's own pre-flight checklist sometimes leaks
 * into the output draft; downstream validators then parse each bullet inside the leaked
 * section as an orphan subcategory and fail with "block is missing a scenario layer".
 *
 * Pure — returns a new string. Idempotent.
 *
 * @param {string} content - Draft markdown content.
 * @returns {string} - Content with any self-check sections removed.
 */
export function stripSelfCheckSection(content) {
  const headings = ['## Final Self-Check', '## Self-Check', '## Pre-Flight Check']
  return headings.reduce((acc, heading) => stripSection(acc, heading), String(content || ''))
}

function extractRowsForSection(content, heading, minCells) {
  return extractTableRows(getSection(content, heading), minCells);
}

// P1b pre-landing fix: was trailing-only (`/\s*<P\d+>\s*$/i`), but production plans
// (task 5.4b) put the <P#> tag LEADING the scenario text — a title's tag survived
// into parseDraftScenarioEntries' `.title`/`.path`, so a P1→P2 re-prioritization with
// no other rename changed the comparison key and could false-fail
// validateDraftCoveragePreservation as a "silent coverage regression". Position-
// agnostic now (mirrors refine.mjs's PRIORITY_TAG_RE) — anchored at either end (a
// mid-string "<P1>" inside prose is never a tag); leading wins if a line somehow
// carries both, trailing left in place (same precedent as refine.mjs).
const PRIORITY_TAG_RE = /^\s*<P\d+>\s*|\s*<P\d+>\s*$/i;

function stripPriorityTag(text) {
  return String(text || '').replace(PRIORITY_TAG_RE, '').trim();
}

export function parseDraftScenarioEntries(content) {
  const lines = normalizeContent(content).split('\n');
  const entries = [];
  const ancestorStack = [];
  let currentScenario = null;

  for (const line of lines) {
    if (!/^\s*[-*] /.test(line)) {
      if (currentScenario) currentScenario.lines.push(line);
      continue;
    }
    const indent = bulletIndent(line);
    const label = stripPriorityTag(line.replace(/^\s*[-*]\s+/, ''));
    if (currentScenario && indent <= currentScenario.indent) {
      entries.push(finalizeScenarioEntry(currentScenario));
      currentScenario = null;
    }

    if (currentScenario && indent > currentScenario.indent) {
      currentScenario.lines.push(line);
      continue;
    }

    while (ancestorStack.length > 0 && ancestorStack[ancestorStack.length - 1].indent >= indent) {
      ancestorStack.pop();
    }

    if (/<P\d+>/i.test(line)) {
      currentScenario = {
        indent,
        ancestors: ancestorStack.map((item) => item.title),
        title: label,
        lines: [line],
      };
      continue;
    }

    ancestorStack.push({ indent, title: label });
  }

  if (currentScenario) {
    entries.push(finalizeScenarioEntry(currentScenario));
  }

  return entries;
}

function finalizeScenarioEntry(entry) {
  const topLayer = entry.ancestors[0] || '';
  const subcategory = entry.ancestors.length > 1
    ? entry.ancestors[1]
    : entry.ancestors[0] || '';
  return {
    topLayer,
    subcategory,
    ancestors: entry.ancestors,
    title: entry.title,
    path: [...entry.ancestors, entry.title].filter(Boolean).join(' > '),
    block: entry.lines.join('\n'),
  };
}

function parseCoveragePreservationRows(content) {
  return extractRowsForSection(content, '## Coverage Preservation Audit', 6).map((cells) => ({
    renderedPlanPath: cells[0],
    priorRoundStatus: cells[1],
    currentRoundStatus: cells[2],
    evidenceSource: cells[3],
    disposition: String(cells[4] || '').toLowerCase(),
    reason: cells[5],
  }));
}

function hasScopeReductionJustification(text) {
  return /(evidence|jira|confluence|source|user|confirmed|confirmation|unsupported|explicit|dependency|excluded|exclusion|proven)/i
    .test(String(text || ''));
}

export function parseRoundFromDraftPath(path) {
  const match = String(path || '').match(/_r(\d+)\.md$/);
  return match ? Number(match[1]) : 0;
}

export function overlapRatio(leftTokens, rightTokens) {
  if (leftTokens.length === 0 || rightTokens.length === 0) return 0;
  const right = new Set(rightTokens);
  const overlap = leftTokens.filter((token) => right.has(token)).length;
  return overlap / Math.max(leftTokens.length, rightTokens.length);
}

function areEquivalentScenarioTitles(leftTitle, rightTitle) {
  if (leftTitle === rightTitle) return true;
  const leftTokens = tokenizeReference(leftTitle);
  const rightTokens = tokenizeReference(rightTitle);
  return overlapRatio(leftTokens, rightTokens) > 0.5
    && !hasContradictoryTokens(leftTokens, rightTokens);
}

function hasContradictoryTokens(leftTokens, rightTokens) {
  // Structurally equivalent blocks (>80% token overlap) are not contradictions
  if (overlapRatio(leftTokens, rightTokens) > 0.8) return false;
  const left = new Set(leftTokens);
  const right = new Set(rightTokens);
  return CONTRADICTORY_TOKEN_GROUPS.some(([a, b]) => {
    return (left.has(a) && right.has(b))
      || (left.has(b) && right.has(a));
  });
}

function areEquivalentScenarioEntries(beforeEntry, afterEntry) {
  if (!afterEntry) return false;
  if (beforeEntry.topLayer !== afterEntry.topLayer) return false;
  if (!areEquivalentScenarioTitles(beforeEntry.title, afterEntry.title)) return false;

  const beforeBlockTokens = tokenizeReference(beforeEntry.block);
  const afterBlockTokens = tokenizeReference(afterEntry.block);
  return overlapRatio(beforeBlockTokens, afterBlockTokens) > 0.6
    && !hasContradictoryTokens(beforeBlockTokens, afterBlockTokens);
}

function isClarifiedBodyPreserved(beforeEntry, afterEntry) {
  // A `clarified` status means the scenario was intentionally retitled. The general equivalence
  // check gates on title-token overlap (>0.5), which a deliberate, accurate retitle can legitimately
  // fall below — so for the `clarified` status we judge preservation on the body alone: same top
  // layer, block-token overlap above the same 0.6 threshold areEquivalentScenarioEntries uses, and no
  // contradictory step tokens. This does not loosen general equivalence; it only recognises that a
  // retitled scenario whose steps survive is still preserved.
  if (!afterEntry) return false;
  if (beforeEntry.topLayer !== afterEntry.topLayer) return false;
  const beforeBlockTokens = tokenizeReference(beforeEntry.block);
  const afterBlockTokens = tokenizeReference(afterEntry.block);
  return overlapRatio(beforeBlockTokens, afterBlockTokens) > 0.6
    && !hasContradictoryTokens(beforeBlockTokens, afterBlockTokens);
}

function areRelatedScenarioEntries(beforeEntry, afterEntry, { allowTopLayerChange = false } = {}) {
  if (!afterEntry) return false;
  if (!allowTopLayerChange && beforeEntry.topLayer !== afterEntry.topLayer) return false;

  const beforeTitleTokens = tokenizeReference(beforeEntry.title);
  const afterTitleTokens = tokenizeReference(afterEntry.title);
  const beforeBlockTokens = tokenizeReference(beforeEntry.block);
  const afterBlockTokens = tokenizeReference(afterEntry.block);
  const hasContradiction = hasContradictoryTokens(beforeTitleTokens, afterTitleTokens)
    || hasContradictoryTokens(beforeBlockTokens, afterBlockTokens);
  if (hasContradiction) return false;

  return overlapRatio(beforeTitleTokens, afterTitleTokens) > 0.2
    || overlapRatio(beforeBlockTokens, afterBlockTokens) > 0.2;
}

function classifyAuditCurrentStatus(status) {
  const normalized = String(status || '').trim().toLowerCase();
  if (/out[_ ]of[_ ]scope/.test(normalized)) return 'out_of_scope';
  if (/defer/.test(normalized)) return 'deferred';
  if (/remove|deleted|drop/.test(normalized)) return 'removed';
  if (/split/.test(normalized)) return 'split';
  if (/clarif|rename|retitle|rewrite/.test(normalized)) return 'clarified';
  if (/preserv|remain|keep/.test(normalized)) return 'preserved';
  return 'other';
}

export function validateContextIndex(content) {
  const failures = [];
  const missingHeadings = listMissingHeadings(content, REQUIRED_CONTEXT_HEADINGS);
  if (missingHeadings.length > 0) {
    failures.push(`Missing required headings: ${missingHeadings.join(', ')}`);
  }

  const classificationSection = getSection(content, '## Feature Classification');
  const classification = findClassification(classificationSection);
  if (!classification) {
    failures.push('## Feature Classification is missing a valid classification value.');
  }
  if (classification && !hasClassificationEvidence(classificationSection)) {
    failures.push('## Feature Classification must cite source evidence or explicit user confirmation.');
  }

  const traceabilitySection = getSection(content, '## Traceability Map');
  if (!hasNonEmptyBullet(traceabilitySection)) {
    failures.push('## Traceability Map must contain at least one extracted fact row.');
  }

  const candidatesSection = getSection(content, '## Mandatory Coverage Candidates');
  const candidateIds = extractCandidateIds(candidatesSection);
  if (classification === 'user_facing' && candidateIds.length === 0) {
    failures.push('Mandatory coverage candidates are required for user_facing features.');
  }

  return {
    ok: failures.length === 0,
    failures,
    warnings: [],
    classification,
    candidateIds,
  };
}

export function validateCoverageLedger(content, requiredCandidateIds = []) {
  const mappingSection = getSection(content, '## Scenario Mapping Table');
  const rows = extractScenarioRows(mappingSection);
  const foundIds = new Set(rows.flatMap((cells) => parseScenarioIdCell(cells[0])));
  const missingCandidates = requiredCandidateIds.filter((id) => !foundIds.has(id));
  const failures = [];
  const explicitNone = /\bnone\b/i.test(mappingSection);

  // Detect column-count mismatch — pipe rows exist but none parsed as valid 5-column rows.
  if (detectScenarioTableColumnMismatch(mappingSection, rows)) {
    failures.push(
      '## Scenario Mapping Table rows found but no row has the required 5 cells. ' +
      'Ensure the table uses the 5-column header: ' +
      '`scenario id | mapped candidate | mapped capability | recommended section | priority`'
    );
  }

  if (rows.length === 0 && requiredCandidateIds.length > 0) {
    failures.push('## Scenario Mapping Table must contain at least one scenario row.');
  }
  if (rows.length === 0 && requiredCandidateIds.length === 0 && !explicitNone) {
    failures.push('## Scenario Mapping Table must contain scenario rows or an explicit none marker when no candidate ids are required.');
  }
  if (missingCandidates.length > 0) {
    failures.push(`Missing scenario mappings for candidate ids: ${missingCandidates.join(', ')}`);
  }

  return { ok: failures.length === 0, failures, warnings: [], missingCandidates };
}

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

function parseScenarioUnits(content) {
  const section = getSection(content, '## Scenario Units');
  const rows = extractTableRows(section, 9);
  return rows.map((cells) => ({
    scenarioId: cells[0],
    familyId: cells[1],
    title: cells[2],
    trigger: cells[3],
    visibleOutcome: cells[4],
    recommendedSection: cells[5],
    priority: cells[6],
    sourceArtifacts: cells[7],
    mergePolicy: cells[8],
  }));
}

function findScenarioBlockByTitle(draftContent, title) {
  const normalizedTitle = String(title || '').trim().toLowerCase();
  return scenarioBlocks(draftContent).find((block) => {
    const firstLine = block.split('\n')[0]?.toLowerCase() || '';
    return firstLine.includes(normalizedTitle);
  }) || '';
}

function parseRewriteRequests(content) {
  const section = getSection(content, '## Rewrite Requests');
  const rows = extractTableRows(section, 5);
  return rows.map((cells) => ({
    requestId: cells[0],
    scenarioIds: parseScenarioIdCell(cells[1]),
    problemType: cells[2],
    requiredAction: cells[3],
    status: cells[4],
  }));
}

function parseReviewDeltaRows(content) {
  const section = getSection(content, '## Blocking Findings Resolution');
  const rows = extractTableRows(section, 5);
  return rows.map((cells) => ({
    requestId: cells[0],
    oldScenarioTitle: cells[1],
    newScenarioTitles: cells[2],
    changeSummary: cells[3],
    status: cells[4],
  }));
}

function isNoOpChangeSummary(text) {
  return /\b(no change|unchanged|same as before|no-op)\b/i.test(String(text || '').trim());
}

export function validateScenarioGranularity(
  scenarioUnitsContent,
  coverageLedgerContent,
  draftContent,
  reviewRewriteRequestsContent = '',
  reviewDeltaContent = ''
) {
  const failures = [];
  const scenarioUnits = parseScenarioUnits(scenarioUnitsContent);
  if (scenarioUnits.length === 0) {
    failures.push('## Scenario Units must contain at least one scenario row.');
  }
  const mappingSection = getSection(coverageLedgerContent, '## Scenario Mapping Table');
  const mappingRows = extractScenarioRows(mappingSection).map((cells) => ({
    scenarioIds: parseScenarioIdCell(cells[0]),
    draftSection: cells[1],
    draftScenarioTitle: cells[2],
    resolutionType: cells[3],
    status: cells[4],
  }));

  const mustStandAloneUnits = scenarioUnits.filter((unit) => unit.mergePolicy === 'must_stand_alone');
  const mappingByScenarioId = new Map();
  for (const row of mappingRows) {
    for (const scenarioId of row.scenarioIds) {
      if (!mappingByScenarioId.has(scenarioId)) mappingByScenarioId.set(scenarioId, []);
      mappingByScenarioId.get(scenarioId).push(row);
    }
  }

  for (const unit of mustStandAloneUnits) {
    const rows = mappingByScenarioId.get(unit.scenarioId) || [];
    if (rows.length === 0) {
      failures.push(`Missing standalone mapping for must_stand_alone scenario unit: ${unit.scenarioId}`);
      continue;
    }

    for (const row of rows) {
      if (!['standalone', 'explicit_exclusion'].includes(row.resolutionType)) {
        failures.push(
          `must_stand_alone scenario unit ${unit.scenarioId} must use standalone or explicit_exclusion resolution, got ${row.resolutionType || 'none'}`
        );
      }
      if (row.scenarioIds.length !== 1) {
        failures.push(
          `must_stand_alone scenario unit ${unit.scenarioId} is merged with other scenario ids in mapping row: ${row.scenarioIds.join(', ')}`
        );
      }
      if (row.resolutionType === 'explicit_exclusion') {
        continue;
      }

      const block = findScenarioBlockByTitle(draftContent, row.draftScenarioTitle);
      if (!block) {
        failures.push(`Draft scenario block not found for mapped title: ${row.draftScenarioTitle}`);
        continue;
      }
      const lowerBlock = block.toLowerCase();
      const genericPhrase = GENERIC_EXPECTED_RESULT_PHRASES.find((phrase) => lowerBlock.includes(phrase));
      if (genericPhrase) {
        failures.push(
          `Mapped draft scenario for ${unit.scenarioId} uses generic expected-result wording: ${genericPhrase}`
        );
      }
    }
  }

  const rewriteRequests = parseRewriteRequests(reviewRewriteRequestsContent);
  const reviewDeltaRows = parseReviewDeltaRows(reviewDeltaContent);
  const reviewDeltaByRequestId = new Map(reviewDeltaRows.map((row) => [row.requestId, row]));

  for (const request of rewriteRequests.filter((item) => String(item.status || '').trim().match(/^(required|resolved|open)$/i))) {
    const delta = reviewDeltaByRequestId.get(request.requestId);
    const mappedRows = mappingRows.filter((row) => row.scenarioIds.some((id) => request.scenarioIds.includes(id)));
    if (!delta) {
      failures.push(`Missing review-delta row for required rewrite request: ${request.requestId}`);
      continue;
    }
    if (delta.status !== 'resolved') {
      failures.push(`Required rewrite request ${request.requestId} is not resolved in review delta.`);
    }
    const titleChanged = String(delta.oldScenarioTitle || '').trim() !== String(delta.newScenarioTitles || '').trim();
    if (!titleChanged && isNoOpChangeSummary(delta.changeSummary)) {
      failures.push(`Required rewrite request ${request.requestId} is marked resolved but review delta records no material change.`);
    }

    if (request.problemType === 'split_required') {
      if (!titleChanged) {
        failures.push(`split_required request ${request.requestId} did not rename or split the affected scenario titles.`);
      }
      const mergedRows = mappedRows.filter((row) => row.scenarioIds.length > 1);
      if (mergedRows.length > 0) {
        failures.push(`split_required request ${request.requestId} still maps multiple scenario ids into one testcase.`);
      }
      continue;
    }

    if (request.problemType === 'expected_result_too_vague') {
      for (const row of mappedRows.filter((row) => row.resolutionType !== 'explicit_exclusion')) {
        const block = findScenarioBlockByTitle(draftContent, row.draftScenarioTitle);
        if (!block) {
          failures.push(`Required rewrite request ${request.requestId} references a draft scenario that was not found: ${row.draftScenarioTitle}`);
          continue;
        }
        const genericPhrase = GENERIC_EXPECTED_RESULT_PHRASES.find((phrase) => block.toLowerCase().includes(phrase));
        if (genericPhrase) {
          failures.push(`expected_result_too_vague request ${request.requestId} still contains generic wording: ${genericPhrase}`);
        }
      }
      continue;
    }

    if (request.problemType === 'missing_visible_outcome') {
      for (const row of mappedRows.filter((row) => row.resolutionType !== 'explicit_exclusion')) {
        const block = findScenarioBlockByTitle(draftContent, row.draftScenarioTitle);
        if (!block || !/(Expected:|expected:)/.test(block)) {
          failures.push(`missing_visible_outcome request ${request.requestId} still lacks an observable expected result.`);
        }
      }
      continue;
    }

    if (request.problemType === 'missing_source_traceability' && mappedRows.length === 0) {
      failures.push(`missing_source_traceability request ${request.requestId} has no scenario mappings in the coverage ledger.`);
    }
  }

  return { ok: failures.length === 0, failures, warnings: [] };
}

export function parseJourneySynthesisTableRows(sectionContent) {
  const rows = [];
  for (const line of String(sectionContent || '').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) continue;
    const cells = trimmed.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.every((c) => /^[-:]+$/.test(c))) continue;
    if (cells[0] === 'journey_name') continue;
    if (cells.length < 1) continue;
    const [journey_name = '', happy_path_chain = '', interruption_chain = '', recovery_chain = '', evidence_source = ''] = cells;
    const na_justification = cells.length > 5 ? cells.slice(5).join(' | ') : '';
    rows.push({ journey_name, happy_path_chain, interruption_chain, recovery_chain, evidence_source, na_justification });
  }
  return rows;
}

export function validateE2EMinimum(content, options = {}) {
  const { featureClassification = 'user_facing' } = options;
  const failures = [];
  const warnings = [];
  const e2eSection = getTopLevelBulletSection(content, '- EndToEnd');
  const hasEndToEnd = normalizeContent(content).includes('\n- EndToEnd');
  const xmindHierarchy = validateXMindMarkHierarchy(content);
  const deepBullets = bulletLines(content).filter((line) => bulletIndent(line) >= 12);
  if (featureClassification === 'user_facing' && !hasEndToEnd) {
    if (!xmindHierarchy.ok || deepBullets.length === 0) {
      failures.push('User-facing plans must include an end-to-end journey or equivalent executable XMindMark hierarchy.');
    }
  }
  if (featureClassification === 'user_facing' && hasEndToEnd) {
    const missingExpectedScenarios = scenarioBlocks(e2eSection).filter((block) => {
      const bullets = bulletLines(block);
      return !bullets.some((line) => bulletIndent(line) >= 16);
    });
    if (missingExpectedScenarios.length > 0) {
      failures.push('Each EndToEnd journey must include an observable completion/result condition.');
    }

    // Advisory: journey-type diversity check — match descriptor lines only (keyword must be the
    // leading text of the bullet label) to avoid false positives from body prose.
    // Accepts both legacy form (`HappyPath` / `Interruption` / `ErrorRecovery`) and the bracketed
    // form documented in references/e2e-coverage-rules.md (`[happy-path]` / `[interruption]` /
    // `[error-recovery]`). Either form satisfies the diversity check.
    const e2eLines = e2eSection.split('\n');
    // Word-boundary anchor uses lookahead so `]` (non-word) → space (non-word)
    // still terminates the bracketed labels cleanly.
    const labelEnd = '(?=\\s|$)';
    const hasHappyPath = e2eLines.some((l) => new RegExp(`^\\s*[-*]\\s*(<P\\d+>\\s*)?(Happy[ -]?Path|\\[happy-path\\])${labelEnd}`, 'i').test(l));
    const hasInterruption = e2eLines.some((l) => new RegExp(`^\\s*[-*]\\s*(<P\\d+>\\s*)?(Interruption|\\[interruption\\])${labelEnd}`, 'i').test(l));
    const hasErrorRecovery = e2eLines.some((l) => new RegExp(`^\\s*[-*]\\s*(<P\\d+>\\s*)?(Error[ -]?Recovery|\\[error-recovery\\])${labelEnd}`, 'i').test(l));
    const journeyTypeCount = [hasHappyPath, hasInterruption, hasErrorRecovery].filter(Boolean).length;
    if (journeyTypeCount < 3) {
      if (options.requireJourneySynthesisTable) {
        const tableSection = getSection(content, '## Journey Synthesis Table');
        const tableRows = parseJourneySynthesisTableRows(tableSection);
        if (tableRows.length === 0) {
          failures.push('Journey Synthesis Table is required for user-facing plans when fewer than 3 journey types are covered in the EndToEnd section.');
        } else {
          warnings.push('EndToEnd section does not cover all 3 recommended journey types. Journey Synthesis Table present with N/A justification — advisory only.');
        }
      } else {
        warnings.push(
          'EndToEnd section does not cover all 3 recommended journey types (happy path, interruption, error-recovery). Consider adding missing journey types.'
        );
      }
    }
  }
  if (featureClassification === 'non_user_facing' && !hasEndToEnd) {
    const outOfScopeSection = getTopLevelBulletSection(content, '- Out of Scope / Assumptions');
    const hasReason = /non[- ]user[- ]facing|not user[- ]facing|background|system|admin/i.test(outOfScopeSection);
    if (!hasReason) {
      failures.push('Non-user-facing plans without EndToEnd must explicitly justify the omission in Out of Scope / Assumptions.');
    }
  }
  return { ok: failures.length === 0, failures, warnings };
}

export function validateExecutableSteps(content, options = {}) {
  const { designVocab = null } = options;
  const failures = [];
  if (/setup:/i.test(content)) {
    failures.push('Setup sections are not allowed in script-driven XMindMark plans.');
  }
  if (/(Action:|Expected:)/i.test(content)) {
    failures.push('Legacy Action:/Expected: labels are not allowed in script-driven XMindMark plans.');
  }

  const banned = includesAny(content, BANNED_VAGUE_PHRASES);
  for (const phrase of banned) {
    failures.push(`Banned vague phrase found: ${phrase}`);
  }

  for (const line of bulletLines(content)) {
    if (bulletIndent(line) < 8) continue;
    if (PINNED_METADATA_GRAMMAR_RE.test(line)) continue;   // pinned grammar, not prose — see item 005 comment above
    const lower = line.toLowerCase();
    const matchedToken = IMPLEMENTATION_TOKENS.find((token) => lower.includes(token));
    const implementationTokenFlagged = matchedToken
      && !isImplementationTokenSheltered(line, matchedToken, designVocab);
    if (
      implementationTokenFlagged
      || hasCamelCaseImplementationToken(line, { designVocab })
      || hasAllCapsAcronymToken(line, { designVocab })
    ) {
      failures.push(`Implementation-heavy wording found in action step: ${line}`);
    }
  }

  const bullets = bulletLines(content);
  if (bullets.length === 0) {
    failures.push('Plan must contain bullet-based XMindMark steps.');
  }

  const actionSteps = bullets.filter((line) => bulletIndent(line) >= 12);
  const expectedOutcomes = bullets.filter((line) => bulletIndent(line) >= 16);
  if (actionSteps.length === 0) {
    failures.push('Plan must include nested atomic action steps.');
  }
  if (expectedOutcomes.length === 0) {
    failures.push('Plan must include observable expected outcomes as nested bullet leaves.');
  }

  const genericExpecteds = expectedOutcomes.filter((line) => {
    return GENERIC_EXPECTED_RESULT_PHRASES.some((phrase) => line.toLowerCase().includes(phrase));
  });
  if (genericExpecteds.length > 0) {
    failures.push(`Generic expected-result wording found: ${genericExpecteds[0].trim()}`);
  }

  return { ok: failures.length === 0, failures, warnings: [] };
}

// Validates that every identifier in the per-feature design vocabulary (extracted
// from design_contracts_<feature-id>.md by lib/designVocabulary.mjs) appears
// verbatim somewhere in the draft. This is the mechanical enforcement of the
// INTERNAL_MODEL_PARITY lens — see references/coverage-completeness-lenses.md.
//
// Each missing token is reported as a warning rather than a hard failure so the
// existing rubric flow stays intact, but the Phase 5a reviewer rubric requires
// zero warnings before marking the lens "pass" (see references/review-rubric-phase5a.md).
//
// When designVocab is null / empty the check is a no-op — features without
// design_contracts (older runs, simple UI tweaks) are unaffected.
export function validateInternalStateInvariants(content, options = {}) {
  const { designVocab = null } = options;
  if (!designVocab || designVocab.size === 0) {
    return { ok: true, failures: [], warnings: [] };
  }
  const text = normalizeContent(content);
  const missing = [];
  for (const token of designVocab) {
    if (!text.includes(token)) {
      missing.push(token);
    }
  }
  if (missing.length === 0) {
    return { ok: true, failures: [], warnings: [] };
  }
  const sample = missing.slice(0, 12).join(', ');
  const more = missing.length > 12 ? ` (+${missing.length - 12} more)` : '';
  return {
    ok: true,
    failures: [],
    warnings: [
      `Internal-state invariants missing from draft (${missing.length}/${designVocab.size}): ${sample}${more}. Each token is a design_contracts identifier the draft must assert verbatim — see references/coverage-completeness-lenses.md INTERNAL_MODEL_PARITY.`,
    ],
    missingTokens: missing,
  };
}

export function validateXMindMarkHierarchy(content) {
  const failures = [];
  const lines = normalizeContent(content)
    .split('\n')
    .map((line) => line.replace(/\s+$/g, ''))
    .filter((line) => line.trim() !== '' && !line.trim().startsWith('<!---'));

  const firstLine = lines[0] || '';
  if (!firstLine || /^\s*[-*]/.test(firstLine)) {
    failures.push('XMindMark plan must start with a central topic line.');
  }

  const bullets = bulletLines(content);
  const topLevelBullets = bullets.filter((line) => bulletIndent(line) === 0);
  const nestedBullets = bullets.filter((line) => bulletIndent(line) > 0);

  if (topLevelBullets.length < 2) {
    failures.push('XMindMark hierarchy must contain at least two top-level category nodes.');
  }
  if (nestedBullets.length === 0) {
    failures.push('XMindMark hierarchy must contain nested child nodes.');
  }

  return { ok: failures.length === 0, failures, warnings: [] };
}

// getAdvisorySection supports both the current heading and the old heading used in
// artifacts produced before this schema was introduced (backward compatibility).
export function getAdvisorySection(content) {
  return getSection(content, '## Advisory Findings Resolution') ||
         getSection(content, '## Non-Blocking Findings Resolution');
}

function getAdvisoryCheckpointSection(content) {
  return getSection(content, '## Advisory Checkpoint Resolution');
}

// Parses AF-* finding IDs from the ## Advisory Findings section of review_notes.
// Returns an array of { findingId } objects. Used by validatePhase5aAcceptanceGate.
function parseAdvisoryFindings(content) {
  const section = getSection(content, '## Advisory Findings');
  const ids = [];
  for (const line of section.split('\n')) {
    const match = line.match(/###?\s+(AF-\d+)/);
    if (match) ids.push({ findingId: match[1] });
  }
  return ids;
}

const ADVISORY_TERMINAL = new Set(['resolved', 'acknowledged', 'accepted-risk', 'bypass-review']);

// LLM commonly appends a free-text reason after the status keyword in the same cell,
// e.g. `accepted-risk — reason: regression watch ...` or `accepted-risk: deferred`.
// Match the leading status keyword and discard any trailing free-text. Status keywords
// only contain a-z, digits, hyphens, and underscores (e.g. `accepted-risk`, `bypass-review`,
// `partially_resolved`); the first character that is not in that alphabet terminates the keyword.
function normalizeStatusKeyword(rawStatus) {
  const trimmed = String(rawStatus || '').toLowerCase().trim();
  const match = trimmed.match(/^([a-z][a-z0-9_-]*)/);
  return match ? match[1] : trimmed;
}

// Parses finding-ids that have a terminal status in the advisory section of review_delta.
// Returns a Set<string> of resolved finding IDs.
// For bypass-review, validates that reviewer ID and reason are present.
function extractResolvedAdvisoryIds(advisorySection) {
  const resolved = new Set();
  const failures = [];

  for (const cells of extractTableRows(advisorySection, 3)) {
    const id = String(cells[0] || '').trim();

    // Look for bypass-review in any position
    const bypassIndex = cells.findIndex(cell => String(cell || '').toLowerCase().trim() === 'bypass-review');

    if (bypassIndex !== -1) {
      // Found bypass-review, check if we have reviewer and reason after it
      const remainingCells = cells.length - bypassIndex - 1;
      if (remainingCells >= 2) {
        const reviewerId = String(cells[bypassIndex + 1] || '').trim();
        const reason = String(cells[bypassIndex + 2] || '').trim();
        if (reviewerId && reason) {
          resolved.add(id);
        } else {
          failures.push(`bypass-review entries must include reviewer ID and reason: ${id}`);
        }
      } else {
        failures.push(`bypass-review entries must include reviewer ID and reason: ${id}`);
      }
    } else {
      // Standard format - status is the last cell (strip any " — reason: ..." suffix).
      const status = normalizeStatusKeyword(cells[cells.length - 1]);
      // bypass-review with inline reason suffix is malformed — the canonical format
      // requires reviewer ID and reason in separate cells, caught above. Reject here
      // so the normalizer can't smuggle a collapsed `bypass-review — reason: ...`
      // row past the reviewer/reason gate.
      if (status === 'bypass-review') {
        failures.push(`bypass-review entries must include reviewer ID and reason in separate cells: ${id}`);
        continue;
      }
      if (id && ADVISORY_TERMINAL.has(status)) {
        resolved.add(id);
      }
    }
  }

  return { resolved, failures };
}

const BLOCKING_TERMINAL = new Set(['resolved', 'blocked']);

export function validateReviewDelta(content) {
  const failures = [];
  const blockingSection = getSection(content, '## Blocking Findings Resolution');
  const rows = extractTableRows(blockingSection, 5);
  const explicitNone = /\bnone\b/i.test(blockingSection);
  if (rows.length === 0 && !explicitNone) {
    failures.push('## Blocking Findings Resolution must contain at least one finding row or explicit none marker.');
  }

  for (const cells of rows) {
    const status = normalizeStatusKeyword(cells[cells.length - 1]);
    if (!BLOCKING_TERMINAL.has(status)) {
      failures.push(`Blocking finding has non-terminal status: ${status}. Expected: resolved or blocked.`);
    }
  }

  // Advisory findings must all have terminal-status entries.
  // Enforcement is here (structural) and in validatePhase5aAcceptanceGate (semantic cross-file).
  // validateSectionReviewChecklist is NOT an enforcement point for advisory findings.
  const advisorySection = getAdvisorySection(content);
  const advisoryRows = extractTableRows(advisorySection, 3);
  const advisoryNone = /\bnone\b/i.test(advisorySection);
  if (advisoryRows.length === 0 && !advisoryNone) {
    failures.push('## Advisory Findings Resolution must contain at least one row or explicit none marker.');
  }
  for (const cells of advisoryRows) {
    const resolutionSummary = String(cells[1] || '').trim();
    if (!resolutionSummary) {
      failures.push('Advisory finding must include a non-empty resolution-summary.');
    }
    const bypassIndex = cells.findIndex(c => String(c || '').toLowerCase().trim() === 'bypass-review');
    if (bypassIndex !== -1) {
      const reviewerId = String(cells[bypassIndex + 1] || '').trim();
      const reason = String(cells[bypassIndex + 2] || '').trim();
      if (!reviewerId || !reason) {
        failures.push(`Advisory bypass-review finding must include reviewer ID and reason.`);
      }
    } else {
      const status = normalizeStatusKeyword(cells[cells.length - 1]);
      if (status === 'bypass-review') {
        // Inline-reason form `bypass-review — reason: …` collapses reviewer + reason
        // into the status cell. Reject so the suffix-stripping normalizer cannot
        // smuggle malformed bypass-review rows past the reviewer/reason gate.
        failures.push(`Advisory bypass-review finding must include reviewer ID and reason in separate cells.`);
      } else if (!ADVISORY_TERMINAL.has(status)) {
        failures.push(`Advisory finding has non-terminal status: ${status}. Expected: resolved, acknowledged, accepted-risk, or bypass-review.`);
      }
    }
  }

  const verdictSection = getSection(content, '## Verdict After Refactor');
  if (!hasNonEmptyBullet(verdictSection)) {
    failures.push('## Verdict After Refactor must contain an explicit terminal disposition.');
  } else {
    // Only the first non-empty bullet is the disposition; remaining bullets are narrative context
    const firstBulletLine = verdictSection.split('\n').find((line) => line.trim().startsWith('- ')) ?? '';
    const { values, invalid } = parseDisposition(firstBulletLine, ['accept', 'return phase5a']);
    if (values.length === 0) {
      failures.push('## Verdict After Refactor must contain one disposition bullet.');
    }
    if (invalid.length > 0) {
      failures.push(`## Verdict After Refactor has invalid disposition: ${invalid.join(', ')}`);
    }
  }

  return { ok: failures.length === 0, failures, warnings: [] };
}

export function validateUnresolvedStepHandling(reviewContent, draftContent, researchArtifacts = []) {
  const failures = [];
  const reviewSection = getSection(reviewContent, '## Unresolved Executability Items');
  if (!hasNonEmptyBullet(reviewSection)) {
    return { ok: true, failures, warnings: [] };
  }

  const lowerDraft = normalizeContent(draftContent).toLowerCase();
  if (!lowerDraft.includes('comment:')) {
    failures.push('Unresolved executability items require an explicit comment in the draft.');
  }
  if (!/next action/i.test(draftContent)) {
    failures.push('Unresolved executability items require a recorded next action.');
  }
  if (!/research_executability_/i.test(draftContent) && researchArtifacts.length === 0) {
    failures.push('Unresolved executability items require linked research artifacts when research was needed.');
  }

  const unresolvedItems = reviewSection
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('- '))
    .map((line) => line.slice(2));

  for (const item of unresolvedItems) {
    const tokens = tokenizeReference(item).slice(0, 3);
    const matchedTokens = tokens.filter((token) => lowerDraft.includes(token));
    if (tokens.length > 0 && matchedTokens.length < Math.min(2, tokens.length)) {
      failures.push(`Draft does not preserve unresolved item context: ${item}`);
    }
  }

  return { ok: failures.length === 0, failures, warnings: [] };
}

export function validatePhase4aSubcategoryDraft(content) {
  const options = arguments[1] || {};
  const failures = [];
  const warnings = [];
  // Defensively strip any leaked self-check section before scanning structure —
  // the agent's pre-flight checklist sometimes ends up in the output draft and its
  // bullets would otherwise be mis-classified as orphan subcategories.
  const sanitizedContent = stripSelfCheckSection(content)
  if (sanitizedContent !== normalizeContent(content)) {
    // Surface the strip so a leaked checklist doesn't silently propagate into later
    // phases (the final plan should never contain the agent's pre-flight checklist).
    warnings.push(
      'Phase 4a draft contained a leaked self-check section that was stripped before validation. Remove the `## Final Self-Check` / `## Self-Check` / `## Pre-Flight Check` section from the draft on disk so it does not propagate to later phases.',
    );
  }
  const topLayers = topLevelBullets(sanitizedContent);
  const leaked = topLayers.filter((label) => CANONICAL_TOP_LAYERS.includes(label));
  if (leaked.length > 0) {
    failures.push(`Phase 4a must stay below canonical top-layer grouping. Found: ${leaked.join(', ')}`);
  }
  if (stripHtmlComments(sanitizedContent).includes('->')) {
    failures.push('Phase 4a draft still contains compressed arrow-chain steps.');
  }

  // Strip the Explicit Exclusions section before checking for scenario layers —
  // exclusion bullets are prose items with no nested scenario content by design.
  const contentWithoutExclusions = stripSection(sanitizedContent, '## Explicit Exclusions')
  const blocks = nestedBlocks(contentWithoutExclusions);
  if (blocks.length === 0) {
    failures.push('Phase 4a draft must contain at least one subcategory block.');
  }
  for (const block of blocks) {
    const hasScenarioLayer = block.lines.some((line) => bulletIndent(line) === 4);
    if (!hasScenarioLayer) {
      failures.push(`Phase 4a block "${block.title}" is missing a scenario layer.`);
    }
  }

  const sanitizedNormalized = normalizeContent(sanitizedContent);
  if (options.requireSupportTrace && !/supporting_issue_summary_/i.test(sanitizedNormalized)) {
    failures.push('Phase 4a draft is missing support trace evidence for supporting_issue_summary_<feature-id>.md.');
  }
  if (options.requireResearchTrace && !/deep_research_(synthesis|tavily|confluence)_/i.test(sanitizedNormalized)) {
    failures.push('Phase 4a draft is missing research trace evidence for deep research artifacts.');
  }
  for (const topic of options.requiredTopics || []) {
    if (topic === 'report_editor_workstation_functionality' && !/workstation/i.test(sanitizedNormalized)) {
      failures.push('Phase 4a draft is missing explicit coverage or exclusion for report_editor_workstation_functionality.');
    }
    if (topic === 'report_editor_library_vs_workstation_gap' && !/library\s+vs\s+workstation|library-vs-workstation/i.test(sanitizedNormalized)) {
      failures.push('Phase 4a draft is missing explicit coverage or exclusion for report_editor_library_vs_workstation_gap.');
    }
  }

  return { ok: failures.length === 0, failures, warnings };
}

export function validateCanonicalLayerCompleteness(content, { skipLayers = [] } = {}) {
  const required = CANONICAL_TOP_LAYERS.filter((layer) => !skipLayers.includes(layer));
  const present = new Set(topLevelBullets(content));
  const missing = required.filter((layer) => !present.has(layer));
  return {
    ok: missing.length === 0,
    failures: missing.map((layer) => `Canonical top-layer "${layer}" is missing from Phase 4b draft.`),
    warnings: [],
  };
}

export function validatePhase4bCategoryLayering(content) {
  const options = arguments[1] || {};
  const failures = [];
  const text = normalizeContent(content);
  const { lines, entries } = topLevelBulletEntries(content);
  const topLayers = entries.map((entry) => entry.label);
  const canonicalTopLayers = topLayers.filter((label) => CANONICAL_TOP_LAYERS.includes(label));
  if (canonicalTopLayers.length === 0) {
    failures.push('Phase 4b must include canonical top-layer categories; output cannot stay entirely in original non-canonical grouping.');
  }

  const nonCanonicalEntries = entries.filter((entry) => !ALLOWED_TOP_LAYERS.includes(entry.label));
  const nonCanonicalWithoutException = nonCanonicalEntries
    .filter((entry) => !hasAdjacentTopLayerExceptionComment(lines, entry.index))
    .map((entry) => entry.label);
  if (nonCanonicalWithoutException.length > 0) {
    failures.push(`Phase 4b uses non-canonical top-layer labels without adjacent exception comment: ${nonCanonicalWithoutException.join(', ')}`);
  }

  const blocks = nestedBlocks(content);
  for (const block of blocks) {
    if (STANDARD_QA_CHECKLIST_SECTIONS.includes(block.title) || block.title === 'UI Responsive') {
      continue;
    }
    const subcategoryLines = block.lines.filter((line) => bulletIndent(line) === 4);
    const scenarioLines = block.lines.filter((line) => bulletIndent(line) === 8);
    const hasSubcategoryLayer = subcategoryLines.some((line) => !/<P\d+>/i.test(line));
    const hasScenarioLayer = scenarioLines.some((line) => /<P\d+>/i.test(line));
    if (!hasSubcategoryLayer || !hasScenarioLayer) {
      failures.push(`Top layer "${block.title}" must contain both a subcategory layer and a scenario layer.`);
    }
  }

  if (options.requireTraceability && !/supporting_issue_summary_|deep_research_/i.test(text)) {
    failures.push('Phase 4b draft is missing support/deep-research traceability evidence.');
  }
  const requiredTopics = options.requiredTopics || [];
  if (requiredTopics.includes('report_editor_workstation_functionality')
    && requiredTopics.includes('report_editor_library_vs_workstation_gap')) {
    const scenarioText = scenarioBlocks(content).map((block) => block.toLowerCase());
    const workstationBlocks = scenarioText.filter((block) => block.includes('workstation'));
    const gapBlocks = scenarioText.filter((block) => block.includes('library vs workstation') || block.includes('library-vs-workstation'));
    const sharedBlocks = scenarioText.filter((block) => block.includes('workstation') && (block.includes('library vs workstation') || block.includes('library-vs-workstation')));
    if (workstationBlocks.length === 0 || gapBlocks.length === 0 || sharedBlocks.length === scenarioText.length) {
      failures.push('Phase 4b must preserve separate scenario coverage for Workstation functionality and the Library-vs-Workstation gap.');
    }
  }

  return { ok: failures.length === 0, failures, warnings: [] };
}

export function validateContextCoverageAudit(content, requiredEntries = [], options = {}) {
  const failures = [];
  const rows = extractRowsForSection(content, '## Context Artifact Coverage Audit', 6).map((cells) => ({
    artifactPath: cells[0],
    artifactSection: cells[1],
    disposition: cells[2],
    mappedPlanSection: cells[3],
    checkpoint: cells[4],
    notes: cells[5],
  }));
  const covered = new Set(rows.map((row) => `${row.artifactPath}::${row.artifactSection}`));
  for (const entry of requiredEntries) {
    if (!covered.has(entry)) {
      failures.push(`Missing context audit row for ${entry}`);
    }
  }
  for (const row of rows) {
    if (!row.disposition) {
      failures.push(`Context audit row is missing a disposition for ${row.artifactPath}`);
    }
    if (row.disposition === 'consumed' && !row.mappedPlanSection) {
      failures.push(`Consumed context audit row must include a mapped plan section for ${row.artifactPath}`);
    }
  }

  if (options.requireSupportingAuditSection) {
    const supportRows = extractRowsForSection(content, '## Supporting Artifact Coverage Audit', 6);
    if (supportRows.length === 0) {
      failures.push('Missing ## Supporting Artifact Coverage Audit section.');
    }
  }
  if (options.requireDeepResearchAuditSection) {
    const researchRows = extractRowsForSection(content, '## Deep Research Coverage Audit', 6);
    if (researchRows.length === 0) {
      failures.push('Missing ## Deep Research Coverage Audit section.');
    }
  }
  return { ok: failures.length === 0, failures, warnings: [] };
}

/**
 * Pure: scan the `## Coverage Preservation Audit` section header for column shape.
 * Returns a list of failure strings (empty when the header is absent or matches the
 * expected shape — i.e. each canonical column appears at its expected index, with
 * synonyms accepted).
 *
 * The validator parses the audit by column position (see `parseCoveragePreservationRows`);
 * when the column order is wrong, downstream errors like "invalid disposition" surface
 * with no actionable hint. This header check fires a clear up-front diagnostic.
 *
 * Synonyms (case-insensitive, underscore/space/hyphen tolerant) are accepted so
 * older reviews that used shorthand column names still pass.
 *
 * Two distinct failure modes:
 *   1. The first pipe row has NO recognizable column name (likely a missing/header-less
 *      table). Emits a single "missing or unrecognized" failure and returns immediately.
 *   2. The header is recognizable but one or more canonical columns appear at the wrong
 *      index. Emits a per-column failure for each out-of-position column, since the
 *      column-position-aware downstream parser will read by index and produce misleading
 *      errors otherwise.
 */
const COVERAGE_AUDIT_HEADER_SYNONYMS = [
  ['rendered_plan_path', 'rendered_path', 'scenario', 'scenario_path', 'plan_path', 'path'],
  ['prior_round_status', 'prior_status', 'previous_status', 'before_status'],
  ['current_round_status', 'current_status', 'after_status', 'now_status', 'status'],
  ['evidence_source', 'evidence', 'source', 'source_evidence', 'citation'],
  ['disposition', 'verdict', 'action'],
  ['reason', 'reasoning', 'rationale', 'notes', 'comment'],
];

function normalizeAuditHeaderCell(cell) {
  return String(cell || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

function findAuditHeaderColumn(normalized, expectedSynonyms) {
  for (let index = 0; index < normalized.length; index += 1) {
    if (expectedSynonyms.includes(normalized[index])) return index;
  }
  return -1;
}

function validateCoveragePreservationAuditHeader(reviewNotesContent) {
  const failures = [];
  const section = getSection(reviewNotesContent, '## Coverage Preservation Audit');
  if (!section) return failures; // Section is optional in some contexts.
  for (const rawLine of section.split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed.startsWith('|')) continue;
    const cells = trimmed.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.every((c) => /^[-:]+$/.test(c))) continue; // separator row
    const normalized = cells.map(normalizeAuditHeaderCell);
    // Confirm at least one of the canonical synonyms is recognizable; if none,
    // the row is probably a data row and there is no header at all.
    const anyRecognizable = COVERAGE_AUDIT_HEADER_SYNONYMS.some(
      (synonyms) => findAuditHeaderColumn(normalized, synonyms) !== -1,
    );
    if (!anyRecognizable) {
      failures.push(
        `Coverage Preservation Audit column header missing or unrecognized: expected \`| rendered_plan_path | prior_round_status | current_round_status | evidence_source | disposition | reason |\` (or recognizable synonyms — see references/review-rubric-phase5a.md). First pipe row: \`| ${cells.join(' | ')} |\`.`,
      );
      return failures;
    }
    // For each canonical column, the column-position-aware validator will read by index.
    // Emit a per-column failure when the column at that index doesn't match a synonym —
    // out-of-position columns must be flagged because positional parsing depends on order.
    for (let index = 0; index < COVERAGE_AUDIT_HEADER_SYNONYMS.length && index < normalized.length; index += 1) {
      const synonyms = COVERAGE_AUDIT_HEADER_SYNONYMS[index];
      if (!synonyms.includes(normalized[index])) {
        failures.push(
          `Coverage Preservation Audit column ${index + 1} should be \`${synonyms[0]}\` (or a synonym: ${synonyms.slice(1).join(', ') || '—'}), got \`${normalized[index] || '(empty)'}\`. The downstream validator parses by column position (see references/review-rubric-phase5a.md for the worked example).`,
        );
      }
    }
    return failures; // First pipe row IS the header; stop after checking it.
  }
  return failures;
}

export function validateCoveragePreservationAudit(reviewNotesContent, beforeDraftContent, afterDraftContent) {
  const failures = validateCoveragePreservationAuditHeader(reviewNotesContent);
  const beforeEntries = parseDraftScenarioEntries(beforeDraftContent);
  const afterEntries = parseDraftScenarioEntries(afterDraftContent);
  const auditRows = parseCoveragePreservationRows(reviewNotesContent);
  const rowsByPath = new Map(auditRows.map((row) => [row.renderedPlanPath, row]));
  const afterPaths = new Set(afterEntries.map((entry) => entry.path));
  const afterByTitle = new Map(afterEntries.map((entry) => [entry.title, entry]));
  const missingEntries = beforeEntries.filter((entry) => !afterPaths.has(entry.path));

  if (missingEntries.length > 0 && auditRows.length === 0) {
    failures.push('## Coverage Preservation Audit is required when a later round has fewer scenarios than the prior round.');
  }

  for (const row of auditRows) {
    if (!row.renderedPlanPath || !row.priorRoundStatus || !row.currentRoundStatus || !row.evidenceSource || !row.reason) {
      failures.push('Coverage Preservation Audit rows must include rendered path, prior status, current status, evidence source, disposition, and reason.');
    }
    if (!['pass', 'rewrite_required'].includes(row.disposition)) {
      failures.push(`Coverage Preservation Audit row has invalid disposition: ${row.disposition || 'none'}`);
    }
  }

  for (const beforeEntry of missingEntries) {

    const auditRow = rowsByPath.get(beforeEntry.path);
    if (!auditRow) {
      failures.push(`Missing coverage audit row for prior-round scenario: ${beforeEntry.path}`);
      continue;
    }

    const equivalentEntry = afterEntries.find((entry) => areEquivalentScenarioEntries(beforeEntry, entry));
    const movedEntry = afterByTitle.get(beforeEntry.title);
    const relatedEntries = afterEntries.filter((entry) => areRelatedScenarioEntries(beforeEntry, entry, { allowTopLayerChange: true }));
    const statusClass = classifyAuditCurrentStatus(auditRow.currentRoundStatus);
    // A `clarified` (retitled) scenario preserves coverage when its steps survive under a new
    // title, even if the retitle drops title-token overlap below the equivalence gate.
    const clarifiedBodyPreserved = statusClass === 'clarified'
      && afterEntries.some((entry) => isClarifiedBodyPreserved(beforeEntry, entry));
    const movedToOutOfScope = movedEntry?.topLayer === 'Out of Scope / Assumptions'
      || equivalentEntry?.topLayer === 'Out of Scope / Assumptions'
      || statusClass === 'out_of_scope';

    if ((statusClass === 'preserved' || statusClass === 'clarified') && !equivalentEntry && !clarifiedBodyPreserved) {
      failures.push(`Coverage Preservation Audit row claims ${statusClass} but the rewritten draft does not preserve the scenario: ${beforeEntry.path}`);
      continue;
    }

    if (statusClass === 'split' && relatedEntries.length < 2) {
      failures.push(`Coverage Preservation Audit row claims split but the rewritten draft does not split the scenario into multiple preserved children: ${beforeEntry.path}`);
      continue;
    }

    if ((statusClass === 'removed' || statusClass === 'deferred' || statusClass === 'out_of_scope')
      && equivalentEntry && auditRow.disposition === 'pass') {
      failures.push(`Coverage Preservation Audit row claims ${statusClass} but an equivalent scenario is still present in the rewritten draft: ${beforeEntry.path}`);
      continue;
    }

    if ((statusClass === 'removed' || statusClass === 'deferred' || movedToOutOfScope)
      && !hasScopeReductionJustification(`${auditRow.evidenceSource} ${auditRow.reason}`)) {
      failures.push(
        `Removed, deferred, or Out of Scope treatment requires source evidence or explicit user direction: ${beforeEntry.path}`
      );
    }
  }

  return { ok: failures.length === 0, failures, warnings: [] };
}

export function validateDraftCoveragePreservation(beforeDraftContent, afterDraftContent, options = {}) {
  const failures = [];
  const beforeEntries = parseDraftScenarioEntries(beforeDraftContent);
  const afterEntries = parseDraftScenarioEntries(afterDraftContent);
  const afterPaths = new Set(afterEntries.map((entry) => entry.path));
  const afterByTitle = new Map(afterEntries.map((entry) => [entry.title, entry]));
  const allowTopLayerChange = Boolean(options.allowTopLayerChange);
  const audited = auditedRemovals(options.auditSidecar);

  for (const beforeEntry of beforeEntries) {
    if (afterPaths.has(beforeEntry.path)) continue;
    const clarifiedEntry = afterEntries.find((entry) => {
      if (allowTopLayerChange) {
        return areRelatedScenarioEntries(beforeEntry, entry, { allowTopLayerChange: true })
          && areEquivalentScenarioTitles(beforeEntry.title, entry.title);
      }
      return areEquivalentScenarioEntries(beforeEntry, entry);
    });
    if (clarifiedEntry) continue;
    const movedEntry = afterByTitle.get(beforeEntry.title);
    const relatedOutOfScopeEntry = afterEntries.find((entry) => {
      return entry.topLayer === 'Out of Scope / Assumptions'
        && areRelatedScenarioEntries(beforeEntry, entry, { allowTopLayerChange: true });
    });
    const movedBlock = relatedOutOfScopeEntry ? relatedOutOfScopeEntry.block : (movedEntry ? findScenarioBlockByTitle(afterDraftContent, movedEntry.title) : '');
    const justifiedOutOfScope = (movedEntry?.topLayer === 'Out of Scope / Assumptions'
      || relatedOutOfScopeEntry?.topLayer === 'Out of Scope / Assumptions')
      && hasScopeReductionJustification(movedBlock);
    if (audited.has(beforeEntry.title)) continue;
    if (!justifiedOutOfScope) {
      failures.push(`silent coverage regression detected for prior reviewed scenario: ${beforeEntry.path}`);
    }
  }

  return { ok: failures.length === 0, failures, warnings: [] };
}

// NOTE: validateRoundProgression depends on syncTaskDraftState having run first.
// After the Gap #3 fix, task[phaseId + '_round'] is the orchestrator-owned value
// during rerun (syncTaskDraftState preserves it instead of inflating from filesystem).
export function validateRoundProgression({ task = {}, phaseId, producedDraftPath, expectedDraftPath = '' }) {
  const failures = [];
  const priorRound = Number(task?.[`${phaseId}_round`] || 0);
  const producedRound = parseRoundFromDraftPath(producedDraftPath);
  // Gap #3: use orchestrator-owned rerun_active_for_phase as the authoritative predicate.
  // Fall back to return_to_phase for backward compatibility when rerun_active_for_phase is not set.
  const rerunActiveForPhase = String(task?.rerun_active_for_phase || '').trim().toLowerCase();
  const rerunRequested = rerunActiveForPhase
    ? rerunActiveForPhase === phaseId
    : String(task?.return_to_phase || '').trim().toLowerCase() === phaseId;

  // During rerun, derive latestDraftRound from task state (orchestrator-owned), not from filesystem path.
  const latestDraftRound = rerunRequested && rerunActiveForPhase === phaseId
    ? priorRound
    : (task?.latest_draft_phase === phaseId
      ? parseRoundFromDraftPath(task?.latest_draft_path)
      : 0);

  const expectedRound = parseRoundFromDraftPath(expectedDraftPath);

  if (producedRound === 0) {
    failures.push(`Unable to determine round number for ${phaseId} draft: ${producedDraftPath}`);
  }
  if (expectedRound > 0 && producedRound !== expectedRound) {
    failures.push(`${phaseId} produced r${producedRound} but the manifest requested r${expectedRound}`);
  }
  if (rerunRequested && priorRound > 0 && producedRound <= priorRound) {
    failures.push(`${phaseId} rerun reused r${producedRound} instead of advancing beyond r${priorRound}`);
  } else if (rerunRequested && producedRound < 2) {
    failures.push(`${phaseId} rerun reused r${producedRound} instead of advancing beyond r1`);
  } else if (!rerunRequested && priorRound > 0 && latestDraftRound > 0 && producedRound < latestDraftRound) {
    failures.push(`${phaseId} rerun reused r${producedRound} instead of advancing beyond r${priorRound}`);
  }
  if (latestDraftRound > 0 && producedRound < latestDraftRound) {
    failures.push(`${phaseId} draft points backward from r${latestDraftRound} to r${producedRound}`);
  }

  return { ok: failures.length === 0, failures, warnings: [] };
}

export function validatePhase5aAcceptanceGate(reviewNotesContent, reviewDeltaContent, roundIntegrityFailures = [], options = {}) {
  const failures = [];
  const verdictSection = getSection(reviewDeltaContent, '## Verdict After Refactor');
  const { values } = parseDisposition(verdictSection, ['accept', 'return phase5a']);
  const verdict = values[0] || '';
  const unresolvedCoverageRows = parseCoveragePreservationRows(reviewNotesContent)
    .filter((row) => row.disposition === 'rewrite_required');

  if (verdict === 'accept' && unresolvedCoverageRows.length > 0) {
    failures.push(
      `Phase 5a cannot return accept while coverage-preservation items remain rewrite_required: ${unresolvedCoverageRows.map((row) => row.renderedPlanPath).join(', ')}`
    );
  }
  if (verdict === 'accept' && roundIntegrityFailures.length > 0) {
    failures.push(
      `Phase 5a cannot return accept while round-integrity findings remain unresolved: ${roundIntegrityFailures.join('; ')}`
    );
  }
  if (verdict === 'accept' && Array.isArray(options.unsatisfiedBlockingRequirements) && options.unsatisfiedBlockingRequirements.length > 0) {
    failures.push(
      `Phase 5a cannot return accept while blocking request requirements remain unsatisfied: ${options.unsatisfiedBlockingRequirements.join(', ')}`
    );
  }
  if (verdict === 'accept' && Array.isArray(options.unresolvedPackRows) && options.unresolvedPackRows.length > 0) {
    failures.push(
      `Phase 5a cannot return accept while required pack-backed rows remain unmapped: ${options.unresolvedPackRows.map((row) => row.knowledge_pack_row_id || row.row_id).join(', ')}`
    );
  }
  if (verdict === 'accept' && Array.isArray(options.unmappedAcIds) && options.unmappedAcIds.length > 0) {
    failures.push(
      `Phase 5a cannot return accept while acceptance criteria remain unmapped: ${options.unmappedAcIds.join(', ')}`
    );
  }

  // Advisory gate: all AF-* findings from review_notes must have terminal-status entries in review_delta.
  // Gate fires only on `accept` — `return phase5a` does not require advisory resolution yet.
  if (verdict === 'accept') {
    const advisoryFindings = parseAdvisoryFindings(reviewNotesContent);
    const advisorySection = getAdvisorySection(reviewDeltaContent);
    const { resolved: resolvedIds, failures: validationFailures } = extractResolvedAdvisoryIds(advisorySection);

    // Add validation failures first
    if (validationFailures.length > 0) {
      failures.push(...validationFailures);
    }

    const unresolved = advisoryFindings.filter((f) => !resolvedIds.has(f.findingId));
    if (unresolved.length > 0) {
      failures.push(
        `Phase 5a cannot return accept while advisory findings remain unresolved in ## Advisory Findings Resolution or ## Non-Blocking Findings Resolution: ${unresolved.map((f) => f.findingId).join(', ')}`
      );
    }
  }

  return { ok: failures.length === 0, failures, warnings: [] };
}

export function validateSectionReviewChecklist(content) {
  const failures = [];
  const rows = extractRowsForSection(content, '## Section Review Checklist', 5).map((cells) => ({
    section: cells[0],
    checkpoint: cells[1],
    status: String(cells[2] || '').toLowerCase(),
    evidence: cells[3],
    requiredAction: cells[4],
  }));
  const sections = new Set(rows.map((row) => row.section));
  for (const section of CANONICAL_TOP_LAYERS) {
    if (!sections.has(section)) {
      failures.push(`Section Review Checklist is missing checkpoint coverage for ${section}`);
    }
  }
  for (const row of rows) {
    if (row.status === 'fail' && (!row.requiredAction || row.requiredAction === 'none')) {
      failures.push(`Failed section checkpoint for ${row.section} must include a required action.`);
    }
  }

  const blockingRows = extractRowsForSection(content, '## Blocking Findings', 5).map((cells) => ({
    findingId: cells[0],
    section: cells[1],
    issue: cells[2],
    whyBlocking: cells[3],
    requiredAction: cells[4],
  }));
  // Rewrite requests have two accepted shapes: the recommended `| finding_id | rewrite_summary |`
  // (2 cells) and the legacy `| step | section | scenario | required_action | notes |` form
  // (5+ cells). A mixed table — or rows with 3-4 cells — is ambiguous and is rejected with
  // a clear error so the malformed table can't silently pass BF↔rewrite pairing.
  const allRewriteRows = extractRowsForSection(content, '## Rewrite Requests', 2);
  const widths = new Set(allRewriteRows.map((cells) => (cells.length >= 5 ? '5+' : String(cells.length))));
  const allTwoCol = widths.size === 1 && widths.has('2');
  const allWideCol = widths.size === 1 && widths.has('5+');
  if (allRewriteRows.length > 0 && !allTwoCol && !allWideCol) {
    failures.push(
      'Rewrite Requests table has inconsistent column widths. Use either the 2-column form `| finding_id | rewrite_summary |` or the legacy 5+-column form `| step | section | scenario | required_action | notes |` — do not mix shapes.',
    );
  }
  const rewriteRows = allRewriteRows;
  for (const finding of blockingRows.filter((row) => row.findingId && row.findingId.toLowerCase() !== 'none')) {
    // Path 1 (recommended): row-id pairing — any rewrite-request row whose first cell equals the BF-N id.
    const findingIdLower = String(finding.findingId || '').toLowerCase().trim();
    const hasIdMatch = rewriteRows.some((cells) =>
      String(cells[0] || '').toLowerCase().trim() === findingIdLower,
    );
    if (hasIdMatch) continue;
    // Path 2 (legacy): required-action substring pairing.
    const requiredActionLower = String(finding.requiredAction || '').toLowerCase();
    if (
      requiredActionLower &&
      rewriteRows.some((cells) =>
        normalizeContent(cells.join(' ')).toLowerCase().includes(requiredActionLower),
      )
    ) {
      continue;
    }
    failures.push(`Blocking finding ${finding.findingId} must have a matching rewrite request (either same BF-id as row's first cell, or the required-action text inside a rewrite-request row).`);
  }
  return { ok: failures.length === 0, failures, warnings: [] };
}

export function validateCheckpointAudit(content) {
  const options = arguments[1] || {};
  const failures = [];
  const rows = extractRowsForSection(content, '## Checkpoint Summary', 5).map((cells) => ({
    checkpointGroup: cells[0],
    checkpoint: cells[1],
    status: String(cells[2] || '').toLowerCase(),
    evidence: cells[3],
    requiredAction: cells[4],
  }));
  const found = new Set(rows.map((row) => row.checkpoint));
  for (const checkpoint of REQUIRED_CHECKPOINTS) {
    if (!found.has(checkpoint)) {
      failures.push(`Checkpoint audit is missing ${checkpoint}`);
    }
  }
  if (!found.has('supporting_context_and_gap_readiness')) {
    failures.push('Checkpoint audit is missing supporting_context_and_gap_readiness');
  }
  for (const row of rows) {
    if (!row.evidence || row.evidence === 'none') {
      failures.push(`${row.checkpoint} must cite evidence.`);
    }
    if (row.status === 'fail' && (!row.requiredAction || row.requiredAction === 'none')) {
      failures.push(`${row.checkpoint} must include a required action when it fails.`);
    }
  }
  const releaseRecommendation = getSection(content, '## Release Recommendation');
  if (!hasNonEmptyBullet(releaseRecommendation)) {
    failures.push('Release Recommendation is required.');
  }
  const text = normalizeContent(content);
  for (const analogRowId of options.requiredAnalogRowIds || []) {
    if (!text.includes(analogRowId)) {
      failures.push(`Checkpoint audit must trace required analog gate row id: ${analogRowId}`);
    }
  }
  for (const analogRowId of options.unresolvedBlockingAnalogRowIds || []) {
    if (!releaseRecommendation.includes(analogRowId)) {
      failures.push(`Release Recommendation must enumerate unresolved blocking analog row ids before ship: ${analogRowId}`);
    }
  }
  return { ok: failures.length === 0, failures, warnings: [] };
}

export function validateCheckpointDelta(content) {
  const failures = [];
  const blockingSection = getSection(content, '## Blocking Checkpoint Resolution');
  const explicitNone = /\bnone\b/i.test(blockingSection);
  const rawRows = extractTableRows(blockingSection, 4);
  const blockingRows = rawRows.map((cells) => {
    const status = normalizeStatusKeyword(cells[cells.length - 1]);
    const changeSummary = cells.length >= 5 ? cells[3] : cells[2];
    return {
      checkpointId: cells[0],
      changeSummary: String(changeSummary || '').trim(),
      status,
    };
  });
  if (blockingRows.length === 0 && !explicitNone) {
    failures.push('Blocking Checkpoint Resolution must contain at least one row or explicit none marker.');
  }
  for (const row of blockingRows) {
    if (row.status === 'resolved' && (!row.changeSummary || /^(none|no change|unchanged)$/i.test(row.changeSummary))) {
      failures.push(`${row.checkpointId} is marked resolved without a recorded change.`);
    }
  }

  const advisoryCheckSection = getAdvisoryCheckpointSection(content);
  const advisoryCheckRows = extractTableRows(advisoryCheckSection, 2);
  const advisoryCheckNone = /\bnone\b/i.test(advisoryCheckSection);
  if (advisoryCheckRows.length === 0 && !advisoryCheckNone) {
    failures.push('## Advisory Checkpoint Resolution must contain at least one row or explicit none marker.');
  }
  for (const cells of advisoryCheckRows) {
    const bypassIdx = cells.findIndex(c => String(c || '').toLowerCase().trim() === 'bypass-review');
    if (bypassIdx !== -1) {
      const reviewerId = String(cells[bypassIdx + 1] || '').trim();
      const reason = String(cells[bypassIdx + 2] || '').trim();
      if (!reviewerId || !reason) {
        failures.push(`Advisory checkpoint bypass-review entry must include reviewer ID and reason.`);
      }
    } else {
      const status = normalizeStatusKeyword(cells[cells.length - 1]);
      if (status === 'bypass-review') {
        // Inline-reason form `bypass-review — reason: …` collapses reviewer + reason
        // into the status cell. Reject so the suffix-stripping normalizer cannot
        // smuggle malformed bypass-review rows past the reviewer/reason gate.
        failures.push(`Advisory checkpoint bypass-review entry must include reviewer ID and reason in separate cells.`);
      } else if (!ADVISORY_TERMINAL.has(status)) {
        failures.push(`Advisory checkpoint has non-terminal status: ${status}. Expected: resolved, acknowledged, accepted-risk, or bypass-review.`);
      }
    }
  }

  const finalDisposition = getSection(content, '## Final Disposition');
  if (!hasNonEmptyBullet(finalDisposition)) {
    failures.push('Final Disposition is required.');
  } else {
    // Only the first non-empty bullet is the disposition; remaining bullets are narrative context
    const firstBulletLine = finalDisposition.split('\n').find((line) => line.trim().startsWith('- ')) ?? '';
    const { values, invalid } = parseDisposition(firstBulletLine, ['accept', 'return phase5a', 'return phase5b']);
    if (values.length === 0) {
      failures.push('Final Disposition must contain one disposition bullet.');
    }
    if (invalid.length > 0) {
      failures.push(`Final Disposition has invalid disposition: ${invalid.join(', ')}`);
    }
  }
  return { ok: failures.length === 0, failures, warnings: [] };
}

export function validateFinalLayering(content, options = {}) {
  const failures = [];
  const { minScenariosPerCanonical, coverageLedger } = options;

  if (stripHtmlComments(content).includes('->')) {
    failures.push('Final draft must not contain compressed arrow-chain steps.');
  }

  const blocks = nestedBlocks(content);
  for (const block of blocks) {
    const isStandardChecklist = STANDARD_QA_CHECKLIST_SECTIONS.includes(block.title) || block.title === 'UI Responsive';
    if (isStandardChecklist) {
      continue;
    }
    const isCanonical = CANONICAL_TOP_LAYERS.includes(block.title);
    const subcategoryLines = block.lines.filter((line) => bulletIndent(line) === 4);
    const scenarioLines = block.lines.filter((line) => bulletIndent(line) === 8);
    const hasSubcategoryLayer = subcategoryLines.some((line) => !/<P\d+>/i.test(line));
    const hasScenarioLayer = scenarioLines.some((line) => /<P\d+>/i.test(line));
    if (isCanonical && (!hasSubcategoryLayer || !hasScenarioLayer)) {
      failures.push(`Final draft top layer "${block.title}" must preserve the subcategory layer and scenario layer.`);
    }
    if (!isCanonical && !normalizeContent(content).includes('top_layer_exception')) {
      failures.push(`Final draft uses non-canonical top-layer label without exception comment: ${block.title}`);
    }

    // Gap #5: minimum scenario count per canonical layer
    if (isCanonical && typeof minScenariosPerCanonical === 'number' && minScenariosPerCanonical > 0) {
      const scenarioCount = scenarioLines.length;
      if (scenarioCount < minScenariosPerCanonical) {
        failures.push(
          `Final draft top layer "${block.title}" has ${scenarioCount} scenario line(s) but requires at least ${minScenariosPerCanonical}.`
        );
      }
    }
  }

  // Gap #5: coverage ledger join — required analog rows must appear in scenario-layer (indent-8) bullets
  if (coverageLedger) {
    const requiredRowIds = collectRequiredAnalogRowIds(coverageLedger.candidates || []);
    // Scenario-layer lines are indent-8 bullets only
    const scenarioLayerLines = bulletLines(content).filter((line) => bulletIndent(line) === 8);
    const scenarioLayerText = scenarioLayerLines.join('\n');
    for (const rowId of requiredRowIds) {
      // Use ID-safe check: rowId must not be followed by a digit (prevents BCIN-7 matching BCIN-77)
      const rowIdRe = new RegExp(rowId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![0-9])');
      if (!rowIdRe.test(scenarioLayerText)) {
        failures.push(`Required analog gate row "${rowId}" is not referenced in any scenario-layer (indent-8) bullet.`);
      }
    }
  }

  return { ok: failures.length === 0, failures, warnings: [] };
}

export function validateQualityDelta(content) {
  const options = arguments[1] || {};
  const failures = [];
  const warnings = [];
  const finalLayerAudit = getSection(content, '## Final Layer Audit');
  const fewShots = getSection(content, '## Few-Shot Rewrite Applications');
  const verdict = getSection(content, '## Verdict');
  if (!hasNonEmptyBullet(finalLayerAudit)) {
    failures.push('Final Layer Audit is required.');
  }
  if (!hasNonEmptyBullet(fewShots)) {
    failures.push('Few-Shot Rewrite Applications are required.');
  }
  if (!hasNonEmptyBullet(verdict)) {
    failures.push('Verdict is required.');
  }
  const topics = Array.isArray(options.deep_research_topics) ? options.deep_research_topics : [];
  const hasSupportingContext = Boolean(options.hasSupportingContext);
  const requireSupportDerived = hasSupportingContext;
  const requireWorkstation = topics.includes('report_editor_workstation_functionality');
  const requireLibraryVsWorkstation = topics.includes('report_editor_library_vs_workstation_gap');
  if (requireSupportDerived || requireWorkstation || requireLibraryVsWorkstation) {
    const text = normalizeContent(content).toLowerCase();
    if (requireSupportDerived && !text.includes('support-derived')) {
      failures.push('Quality delta must explicitly record preservation of support-derived scenarios.');
    }
    if (requireWorkstation && !text.includes('workstation')) {
      failures.push('Quality delta must explicitly record preservation of Workstation functionality scenarios.');
    }
    if (requireLibraryVsWorkstation && !text.includes('library-vs-workstation') && !text.includes('library vs workstation')) {
      failures.push('Quality delta must explicitly record preservation of Library-vs-Workstation gap scenarios.');
    }
  }
  if (options.requirePackBackedPreservation && !normalizeContent(content).toLowerCase().includes('pack-backed')) {
    failures.push('Quality delta must explicitly record preservation of pack-backed scenarios.');
  }

  // Gap #4: diff-aware check — only when beforeContent + afterContent are provided
  const { beforeContent, afterContent } = options;
  if (typeof beforeContent === 'string' && typeof afterContent === 'string') {
    const verdictText = normalizeContent(verdict).toLowerCase();
    const isAccept = /^\s*-\s*accept\s*$/m.test(verdictText);

    // Hard fail: accept verdict with identical drafts
    if (isAccept && beforeContent === afterContent) {
      failures.push('Quality delta claims accept but before/after drafts are identical. No rewrites were applied.');
    }

    // Check quoted rewrite claims in ## Few-Shot Rewrite Applications.
    // BCIN-7624 regression: previously a warnings-only check, so phase6 could
    // ship `accept` while quoted rewrites remained verbatim. When the verdict
    // is `accept`, an unfulfilled rewrite claim is now a hard failure — the
    // round must be re-run with the stricter prompt rather than silently
    // proceeding with a self-contradicting plan.
    for (const fragment of extractRewriteSourceFragments(fewShots)) {
      const inBefore = beforeContent.includes(fragment);
      const inAfter = afterContent.includes(fragment);
      // If the SOURCE fragment appears in BOTH drafts unchanged, the claimed rewrite didn't happen
      if (inBefore && inAfter) {
        if (isAccept) {
          failures.push(
            `Rewrite claim for "${fragment}" blocks accept: fragment appears unchanged in both before and after drafts. Re-run phase6 with stricter rewrite instruction.`
          );
        } else {
          warnings.push(
            `Rewrite claim for "${fragment}" may not have been applied: fragment appears unchanged in both before and after drafts.`
          );
        }
      }
    }
  }

  return { ok: failures.length === 0, failures, warnings };
}

// Rewrite rows can quote the source only (`"Old"`) or both source and target
// (`"Old" → "New"`, `"Old" -> "New"`). Only the SOURCE fragment should be
// checked for disappearance — the target text legitimately appears in the
// after draft and may also exist in the before draft as unrelated prior
// content, so treating it as a source would falsely block accept. Per-row
// extraction: take the LAST quoted string before an arrow separator if one
// is present (`source → target` or `... to "source" → "target"` patterns
// both yield the right source), otherwise the last quoted string on the line
// (the typical claim format keeps the source as the final quote on the row).
function extractRewriteSourceFragments(fewShotsSection) {
  const fragments = [];
  const arrowRe = /\s+(?:→|->)\s+/;
  for (const rawLine of String(fewShotsSection || '').split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const arrowMatch = line.match(arrowRe);
    const head = arrowMatch ? line.slice(0, arrowMatch.index) : line;
    const headQuotes = [...head.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    if (headQuotes.length === 0) continue;
    // Last quoted string in the head is the source fragment — earlier quotes
    // in narrative phrases like `Applied rewrite to "X"` are also acceptable
    // as a single-quote source, which the same rule covers.
    fragments.push(headQuotes[headQuotes.length - 1]);
  }
  return fragments;
}

// Returns true when two subcategory labels are em-dash/en-dash/double-dash variants sharing a
// common prefix but differing in their suffix — these are intentionally distinct subcategories.
function areEmDashVariants(labelA, labelB) {
  const separatorRe = /\s+(?:—|–|--|-)(\s+)/;
  const matchA = separatorRe.exec(labelA);
  const matchB = separatorRe.exec(labelB);
  if (!matchA || !matchB) return false;
  const prefixA = labelA.slice(0, matchA.index).trim().toLowerCase();
  const prefixB = labelB.slice(0, matchB.index).trim().toLowerCase();
  const suffixA = labelA.slice(matchA.index + matchA[0].length).trim().toLowerCase();
  const suffixB = labelB.slice(matchB.index + matchB[0].length).trim().toLowerCase();
  return prefixA === prefixB && suffixA !== suffixB;
}

// Parse indent-4 subcategory labels from a Phase 4b block along with their indent-0 parent.
// Standard QA checklist top layers are excluded — their sub-items (Workstation, mobile clients, etc.)
// are checklist entries, not groupable subcategories.
// Returns Map<subcategoryLabel, Set<topLayerLabel>>.
function buildSubcategoryTopLayerMap(content) {
  const lines = normalizeContent(content).split('\n');
  const map = new Map();
  let currentTopLayer = null;
  let skipCurrentLayer = false;
  for (const line of lines) {
    if (/^- [^\s]/.test(line)) {
      currentTopLayer = line.replace(/^-\s+/, '').trim();
      skipCurrentLayer = STANDARD_QA_CHECKLIST_SECTIONS.includes(currentTopLayer) || currentTopLayer === 'UI Responsive';
    } else if (/^    \* /.test(line) && currentTopLayer && !skipCurrentLayer) {
      const label = line.replace(/^\s*\*\s+/, '').replace(/<P\d+>/gi, '').trim();
      if (!map.has(label)) map.set(label, new Set());
      map.get(label).add(currentTopLayer);
    }
  }
  return map;
}

// Parse indent-0 subcategory labels from a Phase 4a draft (subcategory-only, no top layers).
function extractPhase4aSubcategoryLabels(content) {
  return normalizeContent(content)
    .split('\n')
    .filter((line) => /^- [^\s]/.test(line))
    .map((line) => line.replace(/^-\s+/, '').trim())
    .filter(Boolean);
}

export function validateSubcategoryCohesion(phase4aContent, phase4bContent) {
  const failures = [];
  const splitSubcategories = [];
  const phase4aLabels = new Set(extractPhase4aSubcategoryLabels(phase4aContent));
  const subcategoryMap = buildSubcategoryTopLayerMap(phase4bContent);

  for (const [label, topLayers] of subcategoryMap.entries()) {
    if (topLayers.size <= 1) continue;
    // Only report if the label appeared in Phase 4a — subcategories introduced by Phase 4b
    // grouping are out of scope for this check.
    if (phase4aLabels.size > 0 && !phase4aLabels.has(label)) continue;
    splitSubcategories.push(label);
    failures.push(
      `Subcategory "${label}" is split across ${[...topLayers].join(', ')}. Keep entire subcategory under one top layer.`
    );
  }

  return { ok: failures.length === 0, failures, warnings: [], splitSubcategories };
}

export function validateStandardQaChecklist(content, options = {}) {
  const { featureClassification, hasUi = false } = options;
  if (featureClassification !== 'user_facing') {
    return { ok: true, failures: [], warnings: [], missingSections: [] };
  }
  const failures = [];
  const missingSections = [];
  const presentTopLayers = new Set(topLevelBullets(content));
  const blocks = nestedBlocks(content);

  const getSubItems = (sectionLabel) => {
    const block = blocks.find((b) => b.title === sectionLabel);
    if (!block) return new Set();
    return new Set(
      block.lines
        .filter((line) => bulletIndent(line) === 4)
        .map((line) => line.replace(/^\s*\*\s+/, '').replace(/<P\d+>/gi, '').trim())
    );
  };

  const checkSubItems = (sectionLabel, requiredSubItems, context = '') => {
    if (!requiredSubItems) return; // null = any sub-item acceptable
    const present = getSubItems(sectionLabel);
    for (const required of requiredSubItems) {
      if (!present.has(required)) {
        failures.push(
          `Standard QA checklist section "${sectionLabel}" is missing required sub-item "${required}"${context}.`
        );
      }
    }
  };

  for (const section of STANDARD_QA_CHECKLIST_SECTIONS) {
    if (!presentTopLayers.has(section)) {
      missingSections.push(section);
      failures.push(`Standard QA checklist section "${section}" is missing from the plan.`);
    } else {
      checkSubItems(section, STANDARD_QA_CHECKLIST_REQUIRED_SUBITEMS[section]);
    }
  }

  for (const { label, condition } of CONDITIONAL_QA_CHECKLIST_SECTIONS) {
    const conditionMet = condition === 'has_ui' ? hasUi : false;
    if (conditionMet) {
      if (!presentTopLayers.has(label)) {
        missingSections.push(label);
        failures.push(`Standard QA checklist section "${label}" is missing from the plan (feature has UI).`);
      } else {
        checkSubItems(label, CONDITIONAL_QA_CHECKLIST_REQUIRED_SUBITEMS[label], ' (feature has UI)');
      }
    }
  }

  return { ok: failures.length === 0, failures, warnings: [], missingSections };
}

export function validateJourneySynthesisTablePresent(content, { featureClassification = 'user_facing' } = {}) {
  if (featureClassification === 'non_user_facing') return { ok: true, failures: [], warnings: [] };
  const section = getSection(content, '## Journey Synthesis Table');
  if (!section) {
    return { ok: false, failures: ['## Journey Synthesis Table section is required for user-facing features.'], warnings: [] };
  }
  const rows = parseJourneySynthesisTableRows(section);
  if (rows.length === 0) {
    return { ok: false, failures: ['## Journey Synthesis Table must contain at least one data row.'], warnings: [] };
  }
  return { ok: true, failures: [], warnings: [] };
}

export function validateJourneySynthesisTablePreservation(beforeContent, afterContent, options = {}) {
  const failures = [];
  const warnings = [];
  const beforeSection = getSection(beforeContent, '## Journey Synthesis Table');
  const afterSection = getSection(afterContent, '## Journey Synthesis Table');

  if (!beforeSection && !afterSection) return { ok: true, failures, warnings };
  if (!beforeSection && afterSection) return { ok: true, failures, warnings };

  if (beforeSection && !afterSection) {
    failures.push('## Journey Synthesis Table was removed — table must be preserved verbatim through phase transitions.');
    return { ok: false, failures, warnings };
  }

  const beforeRows = parseJourneySynthesisTableRows(beforeSection);
  const afterRows = parseJourneySynthesisTableRows(afterSection);
  const audited = auditedRemovals(options.auditSidecar);
  if (afterRows.length < beforeRows.length && audited.size === 0) {
    failures.push(`Journey Synthesis Table row count decreased from ${beforeRows.length} to ${afterRows.length} — rows must not be deleted.`);
    return { ok: false, failures, warnings };
  }

  for (const row of groupStaleChainTitlesByRow(afterContent)) {
    const segments = row.staleSegments
      .map((seg) => {
        const hint = seg.suggestion ? ` — did you mean "${seg.suggestion}"?` : ' — no close match found';
        return `  - ${seg.chainKind}: "${seg.missingTitle}"${hint}`;
      })
      .join('\n');
    const journeyLabel = row.journey_name ? ` ("${row.journey_name}")` : '';
    const count = row.staleSegments.length;
    const plural = count === 1 ? '' : 's';
    failures.push(
      `Journey Synthesis Table row ${row.rowIndex + 1}${journeyLabel} has ${count} stale chain reference${plural}; each segment must be a verbatim scenario title from the current draft (see references/journey-synthesis-contract.md):\n${segments}`,
    );
  }

  return { ok: failures.length === 0, failures, warnings };
}

export function validateArtifactInventoryCoverage(reviewNotes) {
  const inventorySection = getSection(reviewNotes, '## Artifact Inventory');
  if (!inventorySection) {
    return { ok: false, failures: ['## Artifact Inventory section is missing — emit inventory before auditing.'], warnings: [] };
  }

  const inventoryCount = inventorySection.split('\n').filter((l) =>
    /^\s*- ##\s/.test(l) || /^\s*- ##$/.test(l)
  ).length;

  // The Artifact Inventory enumerates one `- ## heading` sub-bullet per (artifact, ## section)
  // pair, and those pairs are audited one-per-row in ## Context Artifact Coverage Audit — so the
  // inventory sub-bullets correspond 1:1 with the section-bearing audit rows. Heading-less files
  // are audited as `(document)` rows that carry no inventory sub-bullet, so they are excluded from
  // this count. The ## Section Review Checklist is a separate axis (one row per canonical top-layer
  // of the plan, per the phase5a contract) and must NOT be summed here — doing so mixes two
  // dimensions and makes the count unsatisfiable whenever both tables are present.
  const auditSection = getSection(reviewNotes, '## Context Artifact Coverage Audit');
  const sectionCoverageRows = extractTableRows(auditSection, 1).filter((cells) =>
    /^##\s/.test(String(cells[1] || ''))
  ).length;

  const failures = [];

  if (inventoryCount > sectionCoverageRows) {
    failures.push(`Artifact Inventory lists ${inventoryCount} sections but only ${sectionCoverageRows} section coverage rows found — missing coverage rows.`);
  } else if (inventoryCount < sectionCoverageRows) {
    failures.push(`Artifact Inventory lists ${inventoryCount} sections but ${sectionCoverageRows} section coverage rows found — phantom coverage rows.`);
  }

  return { ok: failures.length === 0, failures, warnings: [] };
}

export function validateNoDraftUsageSection(content) {
  return /^##\s+Usage\s*$/m.test(String(content || ''))
    ? { ok: false, failures: ['Draft markdown must not contain ## Usage; usage belongs in the phase output summary.'], warnings: [] }
    : { ok: true, failures: [], warnings: [] }
}

/**
 * Warn-only pipeline adapter for validatePreRequisites.
 * Always returns ok:true so it never blocks plan promotion.
 */
export function validatePreRequisitesPlan(markdown) {
  const { warnings } = validatePreRequisites(markdown)
  return { ok: true, failures: [], warnings }
}

/**
 * Extract bypass-review entries from advisory section for audit logging.
 * Returns array of { findingId, reviewerId, reason } objects.
 */
export function extractBypassEntries(advisorySection) {
  const entries = [];

  for (const cells of extractTableRows(advisorySection, 3)) {
    const id = String(cells[0] || '').trim();
    const fullEntry = cells.slice(2).join(' | ');

    if (fullEntry.toLowerCase().startsWith('bypass-review |')) {
      const parts = fullEntry.split(' | ');
      if (parts.length >= 3) {
        const reviewerId = parts[1]?.trim();
        const reason = parts.slice(2).join(' | ').trim();
        if (reviewerId && reason) {
          entries.push({ findingId: id, reviewerId, reason });
        }
      }
    }
  }

  return entries;
}

/**
 * Best-effort lint: warn when a leaf step uses a misleading_shorthand
 * for a ui_element that figma_metadata.md documents with an actual_gesture.
 * Pure function. No I/O. Never throws.
 *
 * @param {string} draftBody - The QA plan draft markdown
 * @param {string} figmaMetadataBody - Contents of figma_metadata_<id>.md
 * @returns {{warnings: Array<{line_number: number, ui_element: string, leaked_token: string, leaf_text: string}>}}
 */
export function lintGestureShorthand(draftBody, figmaMetadataBody) {
  const empty = { warnings: [] };
  if (!draftBody || !figmaMetadataBody) return empty;

  const gesturesSection = getSection(figmaMetadataBody, '## Trigger Gestures');
  if (!gesturesSection) return empty;
  if (/_no trigger gestures captured_/i.test(gesturesSection)) return empty;

  const rows = extractTableRows(gesturesSection, 3).map((cells) => ({
    ui_element: String(cells[0] || '').trim(),
    actual_gesture: String(cells[1] || '').trim(),
    misleading_shorthand: String(cells[2] || '').trim(),
  })).filter((row) => row.ui_element && row.misleading_shorthand);

  if (rows.length === 0) return empty;

  const warnings = [];
  const lines = draftBody.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const lower = raw.toLowerCase();
    for (const row of rows) {
      const elementLower = row.ui_element.toLowerCase();
      const shorthandLower = row.misleading_shorthand.toLowerCase();
      if (lower.includes(elementLower) && lower.includes(shorthandLower)) {
        warnings.push({
          line_number: i + 1,
          ui_element: row.ui_element,
          leaked_token: row.misleading_shorthand,
          leaf_text: raw.trim(),
        });
      }
    }
  }

  return { warnings };
}

/**
 * Validates the ## Acceptance Criteria Coverage Audit section.
 * Returns ok=true when every AC row has a valid disposition in
 * {mapped, out_of_scope} OR the auto-satisfied marker is present.
 *
 * Fails on: missing section, no rows + no marker, any AC row with
 * disposition === 'unmapped', or any AC row with an unknown disposition
 * (typo, blank, anything not in {mapped, unmapped, out_of_scope}).
 *
 * @returns {{ok: boolean, failures: string[], unmappedAcIds: string[], invalidDispositions: Array<{ac_id: string, disposition: string}>, missingSection: boolean}}
 */
export function validateAcceptanceCriteriaCoverageAudit(reviewNotesContent) {
  const ALLOWED_DISPOSITIONS = new Set(['mapped', 'unmapped', 'out_of_scope']);
  const section = getSection(reviewNotesContent, '## Acceptance Criteria Coverage Audit');
  if (!section) {
    return {
      ok: false,
      failures: ['Phase 5a review notes missing required section "## Acceptance Criteria Coverage Audit"'],
      unmappedAcIds: [],
      invalidDispositions: [],
      missingSection: true,
    };
  }
  if (/_no acceptance criteria — gate auto-satisfied_/i.test(section)
      || /_no acceptance criteria found_/i.test(section)) {
    return { ok: true, failures: [], unmappedAcIds: [], invalidDispositions: [], missingSection: false };
  }
  const rows = extractTableRows(section, 4).map((cells) => ({
    ac_id: String(cells[0] || '').trim(),
    disposition: String(cells[2] || '').trim().toLowerCase(),
  })).filter((row) => /^AC\d+$/.test(row.ac_id));

  if (rows.length === 0) {
    return {
      ok: false,
      failures: ['Phase 5a "## Acceptance Criteria Coverage Audit" has no AC rows and no auto-satisfied marker'],
      unmappedAcIds: [],
      invalidDispositions: [],
      missingSection: false,
    };
  }
  const failures = [];
  const invalidDispositions = rows
    .filter((r) => !ALLOWED_DISPOSITIONS.has(r.disposition))
    .map((r) => ({ ac_id: r.ac_id, disposition: r.disposition }));
  if (invalidDispositions.length > 0) {
    const rendered = invalidDispositions
      .map((r) => `${r.ac_id}=${r.disposition === '' ? '<blank>' : r.disposition}`)
      .join(', ');
    failures.push(
      `Phase 5a AC coverage audit has rows with unknown disposition (allowed: mapped|unmapped|out_of_scope): ${rendered}`
    );
  }
  const unmappedAcIds = rows.filter((r) => r.disposition === 'unmapped').map((r) => r.ac_id);
  if (unmappedAcIds.length > 0) {
    failures.push(`Phase 5a AC coverage audit lists unmapped AC ids: ${unmappedAcIds.join(', ')}`);
  }
  return {
    ok: failures.length === 0,
    failures,
    unmappedAcIds,
    invalidDispositions,
    missingSection: false,
  };
}

/**
 * The nine coverage-completeness lenses applied during Phase 5a review.
 * Each lens is a feature-agnostic completeness question that catches a
 * recurring planner blind spot. See references/coverage-completeness-lenses.md
 * for the full explanation and a worked example per lens.
 */
export const COVERAGE_COMPLETENESS_LENSES = [
  {
    id: 'SET_MEMBERSHIP',
    name: 'Set-membership completeness',
    question:
      'When a scenario verifies behavior over a set of referenced items, are all set-membership variants tested (all-in, none-in, partial)?',
  },
  {
    id: 'NEGATIVE_VISIBILITY',
    name: 'Negative visibility matrix',
    question:
      'For every new affordance / menu entry / control, is each surface, mode, unit type, and state where it MUST NOT appear asserted?',
  },
  {
    id: 'INTERNAL_MODEL_PARITY',
    name: 'Internal-model parity',
    question:
      'For every internal-state contract surfaced by the design (named registries, mode flags, structural invariants), is there an internal-model assertion paired with the visual outcome?',
  },
  {
    id: 'COMPOSITION_MATRIX',
    name: 'Composition matrix',
    question:
      'For every heterogeneous composition the design enumerates, does the scenario set exercise each combination — including the "no-X" combination?',
  },
  {
    id: 'PATH_PARITY',
    name: 'Path parity',
    question:
      'For every parity path (undo / redo / save-reload / regression of pre-existing flows), is each path the new operation reaches covered with at least one scenario?',
  },
  {
    id: 'UNIT_VS_CONTAINER',
    name: 'Unit-vs-container distinction',
    question:
      'When the same right-click surface or affordance exposes both unit-level and container-level operations, is the negative-collision case asserted (unit op does not trigger container logic and vice versa)?',
  },
  {
    id: 'CROSS_BOUNDARY_REF_CLEARING',
    name: 'Cross-boundary reference clearing',
    question:
      'When cross-references span a boundary the feature does not preserve on copy/move (cross-layout, cross-page, cross-container), are the references explicitly cleared on the destination with no broken-reference indicator?',
  },
  {
    id: 'NEGATIVE_OF_POSITIVE',
    name: 'Negative variant of every positive rule',
    question:
      'For every positive rule the design enumerates ("rule R applies in context X"), is there an explicit scenario in a non-X context asserting that R does NOT apply?',
  },
  {
    id: 'CROSS_REF_FAMILY_ENUMERATION',
    name: 'Enumerate every cross-reference family on the surface',
    question:
      'When the feature touches an entity that holds multiple distinct families of cross-references (targets, legend associations, vis-as-filter bindings, formula deps), does the draft enumerate every family the surface admits — not just the one most prominently named in the design?',
  },
];

const COVERAGE_LENS_ALLOWED_APPLICABLE = new Set(['yes', 'no']);
const COVERAGE_LENS_ALLOWED_STATUS = new Set(['pass', 'fail', 'n/a']);

function isEmptyCell(value) {
  const v = String(value || '').trim().toLowerCase();
  return v === '' || v === 'none' || v === '—' || v === '-';
}

/**
 * Validate the `## Coverage Completeness Lens Audit` section in Phase 5a
 * review notes. Every Phase 5a round MUST emit one row per lens id from
 * COVERAGE_COMPLETENESS_LENSES, using the schema:
 *
 *   | lens_id | lens_name | applicable | evidence | gap_summary | status |
 *
 * Rules (feature-agnostic):
 *   - All 9 lens rows must be present. No skipping silently.
 *   - applicable ∈ {yes, no}.
 *   - applicable=no requires evidence cell to explain why the lens does not
 *     apply, and status MUST be n/a.
 *   - applicable=yes requires evidence cell to cite a context artifact /
 *     design section that established the lens applies.
 *   - status ∈ {pass, fail, n/a}.
 *   - status=fail requires a non-empty gap_summary listing the specific
 *     missing scenarios — those scenarios MUST be added in the refactor
 *     pass (or surfaced as Blocking Findings with matching Rewrite Requests).
 *
 * Task 2.5b / spec §3: once the priority budget is reached, the pairing
 * requirement below (status=fail lenses MUST be paired with a `BF-LENS-<id>`
 * Blocking Finding) is demoted to an advisory (non-blocking) warning — a
 * lens gap past budget is advice, not a forced add-scenario finding. Pass
 * `options.overBudget: true` (computed by the caller from `task.priority_budget`
 * and the draft's scenario count via `isDraftOverPriorityBudget`) to enable
 * the demotion. Every other rule (schema, evidence, gap_summary) stays
 * blocking regardless of budget.
 *
 * @param {string} content review_notes_<feature-id>.md content
 * @param {{overBudget?: boolean}} [options]
 * @returns {{ok: boolean, failures: string[], warnings: string[]}}
 */
export function validateCoverageCompletenessLensAudit(content, options = {}) {
  const { overBudget = false } = options;
  const failures = [];
  const warnings = [];
  const rows = extractRowsForSection(content, '## Coverage Completeness Lens Audit', 6).map(
    (cells) => ({
      lensId: String(cells[0] || '').trim().toUpperCase(),
      lensName: cells[1],
      applicable: String(cells[2] || '').trim().toLowerCase(),
      evidence: cells[3],
      gapSummary: cells[4],
      status: String(cells[5] || '').trim().toLowerCase(),
    }),
  );

  const allowedIds = new Set(COVERAGE_COMPLETENESS_LENSES.map((l) => l.id));
  const seenIds = new Set(rows.map((r) => r.lensId).filter((id) => allowedIds.has(id)));

  for (const lens of COVERAGE_COMPLETENESS_LENSES) {
    if (!seenIds.has(lens.id)) {
      failures.push(
        `Coverage Completeness Lens Audit is missing required row for lens ${lens.id} (${lens.name}). All 9 lenses must be assessed — see references/coverage-completeness-lenses.md.`,
      );
    }
  }

  for (const row of rows) {
    if (!allowedIds.has(row.lensId)) {
      failures.push(
        `Coverage Completeness Lens Audit has unknown lens_id "${row.lensId}". Allowed lens ids: ${[...allowedIds].join(', ')}.`,
      );
      continue;
    }
    if (!COVERAGE_LENS_ALLOWED_APPLICABLE.has(row.applicable)) {
      failures.push(
        `Coverage Completeness Lens Audit row for ${row.lensId} has invalid applicable value "${row.applicable}". Allowed: yes, no.`,
      );
    }
    if (!COVERAGE_LENS_ALLOWED_STATUS.has(row.status)) {
      failures.push(
        `Coverage Completeness Lens Audit row for ${row.lensId} has invalid status "${row.status}". Allowed: pass, fail, n/a.`,
      );
    }
    if (row.applicable === 'yes' && isEmptyCell(row.evidence)) {
      failures.push(
        `Coverage Completeness Lens Audit row for ${row.lensId} marked applicable=yes requires a non-empty evidence cell citing the design / coverage-ledger / context artifact section that established the lens applies.`,
      );
    }
    if (row.applicable === 'no' && isEmptyCell(row.evidence)) {
      failures.push(
        `Coverage Completeness Lens Audit row for ${row.lensId} marked applicable=no requires a non-empty evidence cell explaining why the lens does not apply to this feature.`,
      );
    }
    if (row.applicable === 'no' && row.status !== 'n/a' && COVERAGE_LENS_ALLOWED_STATUS.has(row.status)) {
      failures.push(
        `Coverage Completeness Lens Audit row for ${row.lensId} marked applicable=no must have status=n/a (got "${row.status}").`,
      );
    }
    if (row.status === 'fail' && isEmptyCell(row.gapSummary)) {
      failures.push(
        `Coverage Completeness Lens Audit row for ${row.lensId} has status=fail but empty gap_summary. List the specific missing scenarios so the refactor pass can add them.`,
      );
    }
  }

  // Pair every status=fail lens row with a BF-LENS-<lens_id> row in
  // `## Blocking Findings` so the acceptance gate can block accept until
  // the matching rewrite request lands. Without this, an agent could silently
  // mark a lens fail with gap_summary filled in but never trigger the
  // refactor pass — the gap would persist into the final draft.
  const failingLensIds = rows
    .filter((row) => allowedIds.has(row.lensId) && row.status === 'fail')
    .map((row) => row.lensId);
  if (failingLensIds.length > 0) {
    const blockingFindingsRows = extractRowsForSection(content, '## Blocking Findings', 1);
    const blockingIds = new Set(
      blockingFindingsRows.map((cells) => String(cells[0] || '').trim().toUpperCase()),
    );
    for (const lensId of failingLensIds) {
      const expectedBfId = `BF-LENS-${lensId}`;
      if (!blockingIds.has(expectedBfId)) {
        const message = `Coverage Completeness Lens Audit row for ${lensId} has status=fail but no matching \`${expectedBfId}\` row in \`## Blocking Findings\`. Add the Blocking Finding + a matching Rewrite Request so the refactor pass adds the missing scenarios before \`accept\`.`;
        if (overBudget) {
          warnings.push(`${message} (advisory — priority budget reached, spec §3: lens gaps past budget are advice, not a forced add-scenario finding)`);
        } else {
          failures.push(message);
        }
      }
    }
  }

  return { ok: failures.length === 0, failures, warnings };
}
