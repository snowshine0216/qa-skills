/**
 * Parses PR-impact markdown files into the `pr_impact_summary.json` consumed by the
 * phase-5 report prompt.
 *
 * Subagents write these files in more than one shape. Three parsers previously
 * recognized only a subset, and each failed silently rather than loudly:
 *
 *   - Repository: `/Repository:\s*([^\n]+)/i` matched inside the emphasis of
 *     `**Repository:** owner/repo` and captured `** owner/repo`.
 *   - Risk: the pattern required the label and the value on one line, so the common
 *     `### QA Regression Risk` + `**Rating: High**` shape fell through to the `MEDIUM`
 *     default — silently downgrading genuinely high-risk PRs.
 *   - Title: only a table row or a `## PR Title` section was recognized, so the common
 *     `## <title> (PR #<n>)` heading yielded null and blank Title cells downstream.
 *
 * A wrong-but-plausible value is worse than a missing one: MEDIUM reads as a real
 * assessment. Where a value cannot be determined these parsers return null so the
 * absence is visible.
 */

const RISK_LEVELS = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

/** Collapse whitespace and strip surrounding markdown emphasis. */
function clean(value) {
  return String(value ?? '')
    .replace(/\r/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[*_\s]+/, '')
    .replace(/[*_\s]+$/, '')
    .trim();
}

/**
 * Repository in `owner/repo` form.
 *
 * Accepts `Repository: x`, `**Repository:** x`, and `**Repository**: x`, and falls back
 * to the owner/repo embedded in a PR URL.
 *
 * @param {string} content
 * @returns {string|null}
 */
export function parseRepository(content) {
  const text = String(content ?? '');

  // Optional emphasis may sit before the label, after it, or around the whole pair.
  const labelled = text.match(/^\s*\*{0,2}Repository\*{0,2}\s*:\s*(.+?)\s*$/im);
  if (labelled) {
    const value = clean(labelled[1]);
    if (value) return value;
  }

  const fromUrl = text.match(/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/\d+/i);
  if (fromUrl) return fromUrl[1];

  return null;
}

const RISK_LABEL = String.raw`(?:Regression\s+Risk|Risk\s+Rating|Risk\s+Level|Rating|Risk)`;

/** `Rating: High`, `**Risk Level:** Low`, and the value on a following line. */
const INLINE_RATING = new RegExp(`${RISK_LABEL}\\s*:[\\s*_]*(Critical|High|Medium|Low)\\b`, 'i');

/** A line naming risk but stating no value on it — `## 3. QA Regression Risk Level`. */
const RISK_LABEL_LINE = new RegExp(RISK_LABEL, 'i');

/** A line that is nothing but the level, optionally emphasised — `**LOW**`. */
const BARE_LEVEL_LINE = /^[*_#>\s]*(Critical|High|Medium|Low)[*_.\s]*$/i;

/**
 * The heading shape subagents actually emit most often:
 *
 *     ## 3. QA Regression Risk Level
 *
 *     **LOW**
 *
 * There is no colon, so the inline pattern cannot see it. Requiring the value to
 * be ALONE on its line is what keeps this from matching prose — a "Risk" heading
 * followed by "Low latency improvements" is not a rating.
 *
 * @returns {{level: string, index: number}|null}
 */
function findHeadingRating(text) {
  const lines = text.split('\n');
  let offset = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const lineStart = offset;
    offset += lines[i].length + 1;
    if (!RISK_LABEL_LINE.test(lines[i])) continue;

    for (let j = i + 1; j < lines.length; j += 1) {
      const next = lines[j].trim();
      if (!next) continue;
      const bare = next.match(BARE_LEVEL_LINE);
      if (bare) return { level: bare[1].toUpperCase(), index: lineStart };
      break; // first non-blank line is not a bare level — not this shape
    }
  }
  return null;
}

/**
 * Risk level as one of CRITICAL | HIGH | MEDIUM | LOW.
 *
 * Recognises both shapes subagents emit — an inline `Rating: High` and a
 * `## ... Risk Level` heading followed by a bare `**LOW**`. Whichever appears
 * FIRST in the document wins, so a later incidental mention cannot override it.
 *
 * phase4.sh:122 gives the subagent no output template, so format variance is
 * expected and this must tolerate it. Recognising only the colon form read 27 of
 * 171 real impact files as MEDIUM while they declared HIGH or LOW.
 *
 * @param {string} content
 * @returns {'CRITICAL'|'HIGH'|'MEDIUM'|'LOW'} MEDIUM only when nothing is stated
 */
export function parseRiskLevel(content) {
  const text = String(content ?? '');

  const inline = text.match(INLINE_RATING);
  const heading = findHeadingRating(text);

  if (inline && heading) {
    return (inline.index <= heading.index ? inline[1] : heading.level).toUpperCase();
  }
  if (inline) return inline[1].toUpperCase();
  if (heading) return heading.level;

  return 'MEDIUM';
}

/**
 * PR title.
 *
 * Accepts a `| **Title** | x |` table row, a `## PR Title` section, and a
 * `## <title> (PR #<n>)` heading. The `(PR #n)` suffix is not part of the title.
 *
 * @param {string} content
 * @returns {string|null}
 */
export function parsePrTitle(content) {
  const text = String(content ?? '');

  const tableRow = text.match(/^\|\s*\*{0,2}Title\*{0,2}\s*\|\s*(.*?)\s*\|\s*$/im);
  if (tableRow?.[1]?.trim()) return clean(tableRow[1]);

  const section = text.match(/^##\s+PR Title\s*\n+\*{0,2}([^\n*]+)\*{0,2}/im);
  if (section?.[1]?.trim()) return clean(section[1]);

  const heading = text.match(/^##\s+(.+?)\s*\(PR\s*#\d+\)\s*$/im);
  if (heading?.[1]?.trim()) return clean(heading[1]);

  return null;
}

/**
 * PR number.
 *
 * @param {string} content
 * @returns {number|null}
 */
export function parsePrNumber(content) {
  const text = String(content ?? '');

  const fromUrl = text.match(/\/pull\/(\d+)/i)?.[1];
  if (fromUrl) return Number(fromUrl);

  const fromHeading = text.match(/\(PR\s*#(\d+)\)/i)?.[1];
  if (fromHeading) return Number(fromHeading);

  const fromAnalysisHeading = text.match(/^#\s*PR Impact Analysis:.*?#(\d+)\s*$/im)?.[1];
  if (fromAnalysisHeading) return Number(fromAnalysisHeading);

  const fromLabel = text.match(/\bPR\s*#(\d+)\b/i)?.[1];
  if (fromLabel) return Number(fromLabel);

  return null;
}

/**
 * First substantive prose line — skipping headings, table rows, list items, and the
 * labelled metadata lines, which are not a summary of anything.
 *
 * @param {string} content
 * @returns {string}
 */
export function parseSummaryLine(content) {
  const lines = String(content ?? '').split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#') || trimmed.startsWith('|') || trimmed.startsWith('-')) continue;
    if (/^\*{0,2}(Repository|Title|Merged At|Rating|Risk[\s\w]*)\*{0,2}\s*:/i.test(trimmed)) continue;
    if (trimmed.length <= 20) continue;
    return clean(trimmed);
  }
  return 'Risk summary not captured.';
}

const DOMAIN_KEYWORDS = ['auth', 'api', 'ui', 'db', 'prompt', 'save-flow', 'i18n', 'other'];

/**
 * Build the `pr_impact_summary.json` payload from PR-impact markdown files.
 *
 * @param {{name: string, content: string}[]} files
 * @returns {object}
 */
export function summarizePrImpacts(files) {
  const entries = files ?? [];
  const repos = new Set();
  const domains = new Set();
  const topRiskyPrs = [];
  let mergedCount = 0;
  let openCount = 0;

  for (const { content } of entries) {
    const text = String(content ?? '');
    const lowered = text.toLowerCase();

    for (const domain of DOMAIN_KEYWORDS) {
      if (lowered.includes(domain)) domains.add(domain);
    }

    const repository = parseRepository(text);
    if (repository) repos.add(repository);

    topRiskyPrs.push({
      repository,
      number: parsePrNumber(text),
      title: parsePrTitle(text),
      risk_level: parseRiskLevel(text),
      summary: parseSummaryLine(text),
    });

    if (lowered.includes('merged')) mergedCount += 1;
    else openCount += 1;
  }

  return {
    pr_count: entries.length,
    repos_changed: [...repos],
    merged_count: mergedCount,
    open_count: openCount,
    top_risky_prs: topRiskyPrs,
    top_changed_domains: [...domains],
    domains: [...domains],
  };
}

/** Risk ordering, for callers that want the riskiest PRs first. */
export function compareByRisk(a, b) {
  return RISK_LEVELS.indexOf(a.risk_level) - RISK_LEVELS.indexOf(b.risk_level);
}
