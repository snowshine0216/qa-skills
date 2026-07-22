/**
 * Resolves the Jira base URL used to build issue links in generated reports.
 *
 * Resolution previously accepted only `JIRA_SERVER`. This repo's `.env` defines
 * `JIRA_BASE_URL`, so resolution fell through to the placeholder below and every defect
 * link in a generated report pointed at a host that does not exist — a failure that is
 * invisible until someone clicks a link.
 *
 * Both spellings are accepted, and the same order is shared by phase5.sh and
 * build_report_spawn_manifest.mjs so the two cannot drift apart again.
 */

import { readFileSync } from 'node:fs';

/** Used only when nothing else resolves. Deliberately obvious in output. */
export const JIRA_BASE_URL_FALLBACK = 'https://jira.example.com';

/** Accepted keys, in precedence order. */
const KEYS = ['JIRA_SERVER', 'JIRA_BASE_URL'];

/** Strip surrounding quotes and any trailing slash. */
function normalize(value) {
  const trimmed = String(value ?? '').trim().replace(/^["']|["']$/g, '').replace(/\/+$/, '');
  return trimmed || null;
}

/**
 * Read the first accepted key from the text of a dotenv-style file.
 *
 * Commented lines are ignored, and the key must start the line so that a longer name
 * ending in the same suffix (e.g. `OTHER_JIRA_BASE_URL`) does not match.
 *
 * @param {string} text
 * @returns {string|null}
 */
export function parseJiraBaseUrlFromEnvText(text) {
  if (typeof text !== 'string' || !text) return null;
  for (const key of KEYS) {
    const match = text.match(new RegExp(`^\\s*${key}\\s*=\\s*(.*)$`, 'm'));
    const value = normalize(match?.[1]);
    if (value) return value;
  }
  return null;
}

/**
 * Resolve the Jira base URL from the environment, then from each candidate env file in
 * order, then from the placeholder fallback.
 *
 * @param {{env?: object, envFilePaths?: string[]}} options
 * @returns {string}
 */
export function resolveJiraBaseUrl({ env = process.env, envFilePaths = [] } = {}) {
  for (const key of KEYS) {
    const value = normalize(env?.[key]);
    if (value) return value;
  }

  for (const path of envFilePaths) {
    let text;
    try {
      text = readFileSync(path, 'utf8');
    } catch {
      continue; // candidate not present — try the next
    }
    const value = parseJiraBaseUrlFromEnvText(text);
    if (value) return value;
  }

  return JIRA_BASE_URL_FALLBACK;
}
