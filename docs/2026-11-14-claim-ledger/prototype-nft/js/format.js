// Pure formatting helpers (same as the live page's ui/js/format.js, trimmed to what the prototype uses).
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPES[ch]);

export const pct = (ratio) => `${Math.round(ratio * 100)}%`;

export const ratioText = (pair) => (pair && pair[1] ? `${pct(pair[0] / pair[1])} <small>${pair[0]}/${pair[1]}</small>` : '<span class="muted">—</span>');

const KEY = /^[A-Z][A-Z0-9_]+-\d+$/;
export const jiraLink = (key) => (KEY.test(String(key ?? ''))
  ? `<a class="mono jira-link" href="https://strategyagile.atlassian.net/browse/${key}" target="_blank" rel="noopener noreferrer">${key}</a>`
  : `<span class="mono">${esc(key ?? '—')}</span>`);

export const chip = (text, tone) => `<span class="chip chip-${tone}">${esc(text)}</span>`;

export const newBadge = (text = 'NEW') => `<span class="proto-badge">${esc(text)}</span>`;
