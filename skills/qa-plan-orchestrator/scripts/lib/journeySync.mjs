// Pure helper: Journey Synthesis Table cross-phase sync utilities.
// No I/O — all functions accept and return plain values.

const JST_HEADING = '## Journey Synthesis Table';
const STALE_THRESHOLD = 0.6;

function extractJstSection(content) {
  const text = String(content || '');
  const start = text.indexOf(`${JST_HEADING}\n`);
  if (start === -1) return '';
  const bodyStart = start + JST_HEADING.length + 1;
  const rest = text.slice(bodyStart);
  const nextHeading = rest.search(/\n##\s+/);
  return nextHeading === -1 ? rest : rest.slice(0, nextHeading);
}

function parseJstRows(sectionContent) {
  const rows = [];
  for (const line of String(sectionContent || '').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) continue;
    const cells = trimmed.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length === 0) continue;
    if (cells.every((c) => /^[-:]+$/.test(c))) continue;
    if (cells[0] === 'journey_name') continue;
    const [journey_name = '', happy_path_chain = '', interruption_chain = '', recovery_chain = ''] = cells;
    rows.push({ journey_name, happy_path_chain, interruption_chain, recovery_chain });
  }
  return rows;
}

function extractScenarioTitles(content) {
  const titles = new Set();
  for (const line of String(content || '').split('\n')) {
    // Require the `<P\d+>` priority tag so subcategory labels (`* SubcategoryName`)
    // and step bullets never produce false scenario-title matches in stale-JST checks.
    const m = line.match(/^\s+\*\s+<P\d+>\s+(.+)$/i);
    if (m) titles.add(m[1].trim());
  }
  return titles;
}

function levenshtein(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const curr = [i];
    for (let j = 1; j <= n; j++) {
      curr[j] =
        a[i - 1] === b[j - 1]
          ? prev[j - 1]
          : 1 + Math.min(prev[j], curr[j - 1], prev[j - 1]);
    }
    prev = curr;
  }
  return prev[n];
}

function bestMatch(title, candidates) {
  let best = null;
  let bestScore = Infinity;
  const lowerTitle = title.toLowerCase();
  for (const c of candidates) {
    const dist = levenshtein(lowerTitle, c.toLowerCase());
    const maxLen = Math.max(title.length, c.length);
    const ratio = maxLen === 0 ? 0 : dist / maxLen;
    if (ratio < bestScore) {
      bestScore = ratio;
      best = c;
    }
  }
  return bestScore <= STALE_THRESHOLD ? best : null;
}

function pipeCells(line) {
  return String(line || '')
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim().toLowerCase());
}

function isScenarioMappingHeader(line) {
  const cells = pipeCells(line);
  return cells.length >= 5
    && cells[0] === 'scenario id'
    && cells[1] === 'mapped candidate'
    && cells[2] === 'mapped capability'
    && cells[3] === 'recommended section'
    && cells[4] === 'priority';
}

/**
 * Detect when a Scenario Mapping Table section has pipe-delimited rows but
 * none parsed as valid 5-column rows. Used by validateCoverageLedger to
 * surface column-count mismatches without growing qaPlanValidators.mjs.
 *
 * @param {string} section - Raw section text of the Scenario Mapping Table
 * @param {Array}  rows    - Parsed rows (empty when column count is wrong)
 * @returns {boolean}
 */
export function detectScenarioTableColumnMismatch(section, rows) {
  const lines = String(section || '').split('\n').map((line) => line.trim());
  const skipIndices = new Set();
  for (let index = 0; index < lines.length; index += 1) {
    if (/^\|[\s\-:|]+\|$/.test(lines[index])) {
      skipIndices.add(index);
      if (index > 0) skipIndices.add(index - 1);
    }
  }
  const rawPipeRows = lines
    .filter((line, index) => line.startsWith('|') && !skipIndices.has(index) && !isScenarioMappingHeader(line))
    .length;
  return rawPipeRows > 0 && rows.length === 0;
}

/**
 * Group `findStaleChainTitles` output by row so a single broken row produces
 * one diagnostic listing every unmatched segment, instead of one diagnostic
 * per `→`-separated segment. Each result includes the row's `journey_name`
 * for operator-friendly error messages.
 *
 * @param {string} content - Current draft markdown content
 * @returns {{ rowIndex: number, journey_name: string, staleSegments: { chainKind: string, missingTitle: string, suggestion: string|null }[] }[]}
 */
export function groupStaleChainTitlesByRow(content) {
  const stale = findStaleChainTitles(content)
  if (stale.length === 0) return []
  const sectionRows = parseJstRows(extractJstSection(content))
  const byIndex = new Map()
  for (const entry of stale) {
    if (!byIndex.has(entry.rowIndex)) {
      byIndex.set(entry.rowIndex, {
        rowIndex: entry.rowIndex,
        journey_name: sectionRows[entry.rowIndex]?.journey_name ?? '',
        staleSegments: [],
      })
    }
    byIndex.get(entry.rowIndex).staleSegments.push({
      chainKind: entry.chainKind,
      missingTitle: entry.missingTitle,
      suggestion: entry.suggestion,
    })
  }
  return [...byIndex.values()].sort((a, b) => a.rowIndex - b.rowIndex)
}

/**
 * Find JST chain segments whose titles are absent from the current draft's
 * scenario list. Journey-step labels that were never scenario titles are allowed.
 *
 * @param {string} content - Current draft markdown content
 * @returns {{ rowIndex: number, chainKind: string, missingTitle: string, suggestion: string|null }[]}
 */
export function findStaleChainTitles(content) {
  const jstSection = extractJstSection(content);
  if (!jstSection) return [];

  const rows = parseJstRows(jstSection);
  const afterScenarioTitles = extractScenarioTitles(content);
  if (afterScenarioTitles.size === 0) return [];

  const stale = [];
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
    const row = rows[rowIndex];
    const chains = [
      ['happy_path_chain', row.happy_path_chain],
      ['interruption_chain', row.interruption_chain],
      ['recovery_chain', row.recovery_chain],
    ];
    for (const [chainKind, chain] of chains) {
      if (!chain || chain === 'N/A' || chain === '—') continue;
      for (const seg of chain.split('→').map((s) => s.trim()).filter(Boolean)) {
        if (!afterScenarioTitles.has(seg)) {
          stale.push({ rowIndex, chainKind, missingTitle: seg, suggestion: bestMatch(seg, [...afterScenarioTitles]) });
        }
      }
    }
  }
  return stale;
}
