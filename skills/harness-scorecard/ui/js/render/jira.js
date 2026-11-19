// Jira issue links (owner 2026-11-17). Pure. Only a well-formed issue key becomes a link; anything
// else is shown as escaped text.
import { esc } from '../format.js';

export const JIRA_BROWSE = 'https://strategyagile.atlassian.net/browse/';
export const jiraSearchUrl = (jql) => `https://strategyagile.atlassian.net/issues/?jql=${encodeURIComponent(jql)}`;
const KEY = /^[A-Z][A-Z0-9_]+-\d+$/;

export const jiraLink = (key) => (KEY.test(String(key ?? ''))
  ? `<a class="mono jira-link" href="${JIRA_BROWSE}${key}" target="_blank" rel="noopener noreferrer">${key}</a>`
  : `<span class="mono">${esc(key)}</span>`);
