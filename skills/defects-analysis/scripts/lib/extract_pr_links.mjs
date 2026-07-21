/**
 * GitHub pull-request link extraction from Jira issue bodies.
 *
 * Jira descriptions and comments arrive as ADF (Atlassian Document Format) objects.
 * Phase 3 serializes them with JSON.stringify before scanning, which leaves the URL
 * flanked by ADF punctuation and no whitespace:
 *
 *   ..."href":"https://github.com/o/r/pull/23694"}}],"text":"https://github.com/o/r/pull/23694"...
 *
 * A permissive character class such as `[^\s)]+` for the owner/repo segment has nothing
 * to stop it in that string, so it runs past the first `/pull/<n>` and backtracks to the
 * LAST one, capturing the serialization in between. That produced task prompts reading
 * `Analyze PR https://.../pull/23694"},"type":"link"}],"text":"https://.../pull/23694`,
 * and — because the mangled and bare forms are different strings — duplicate requests
 * for a single PR.
 *
 * The fix is to constrain owner and repo to the characters GitHub actually permits, so
 * the match terminates at the first structural character.
 */

/** Characters GitHub allows in an owner or repository name. */
const PR_URL_PATTERN = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+/gi;

/** Same shape, anchored, with captures — used to canonicalize a single URL. */
const PR_URL_ANCHORED = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)/i;

/**
 * Reduce a PR URL to its canonical form, discarding trailing slashes, sub-paths
 * (`/files`, `/commits`), query strings, and fragments.
 *
 * @param {string} url
 * @returns {string|null} canonical URL, or null when the input is not a PR URL
 */
export function normalizePrUrl(url) {
  if (typeof url !== 'string') return null;
  const match = url.match(PR_URL_ANCHORED);
  if (!match) return null;
  const [, owner, repo, number] = match;
  return `https://github.com/${owner}/${repo}/pull/${Number(number)}`;
}

/**
 * Deduplication key. GitHub treats owner and repo case-insensitively, so two spellings
 * denote one PR; the key is lowercased while callers keep the first-seen casing for display.
 *
 * @param {string} canonicalUrl
 * @returns {string}
 */
function dedupeKey(canonicalUrl) {
  return canonicalUrl.toLowerCase();
}

/**
 * Coerce a Jira field that may be a plain string or an ADF object into scannable text.
 *
 * @param {unknown} value
 * @returns {string}
 */
function asText(value) {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return '';
  return JSON.stringify(value);
}

/**
 * Extract every distinct PR URL from one blob of text, in first-seen order.
 *
 * @param {unknown} text plain string or ADF object
 * @returns {string[]} canonical URLs, deduplicated
 */
export function extractPrLinks(text) {
  const haystack = asText(text);
  if (!haystack) return [];

  const found = new Map();
  for (const raw of haystack.match(PR_URL_PATTERN) ?? []) {
    const canonical = normalizePrUrl(raw);
    if (!canonical) continue;
    const key = dedupeKey(canonical);
    if (!found.has(key)) found.set(key, canonical);
  }
  return [...found.values()];
}

/**
 * Extract every distinct PR URL reachable from one Jira issue — its description and all
 * of its comments. A URL appearing in more than one source yields a single entry.
 *
 * @param {object} issue Jira issue with a `fields` object
 * @returns {string[]} canonical URLs, deduplicated, in first-seen order
 */
export function collectIssuePrLinks(issue) {
  const fields = issue?.fields ?? {};
  const sources = [fields.description, ...(fields.comment?.comments ?? []).map((c) => c?.body)];

  const found = new Map();
  for (const source of sources) {
    for (const canonical of extractPrLinks(source)) {
      const key = dedupeKey(canonical);
      if (!found.has(key)) found.set(key, canonical);
    }
  }
  return [...found.values()];
}

/**
 * Extract every distinct PR URL across a set of Jira issues. This is the single
 * deduplication point before requests are emitted — one request per PR, no matter how
 * many issues or sources mention it.
 *
 * @param {object[]} issues
 * @returns {string[]} canonical URLs, deduplicated, in first-seen order
 */
export function collectAllPrLinks(issues) {
  const found = new Map();
  for (const issue of issues ?? []) {
    for (const canonical of collectIssuePrLinks(issue)) {
      const key = dedupeKey(canonical);
      if (!found.has(key)) found.set(key, canonical);
    }
  }
  return [...found.values()];
}
