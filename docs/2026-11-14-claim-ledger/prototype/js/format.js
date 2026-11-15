// Pure formatting helpers. Wilson CI is reused from lib/stats (ADR-0049), not re-implemented.
import { wilson } from '../../../../lib/stats/wilson.mjs';

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPES[ch]);

export const pct = (ratio, digits = 0) => `${(ratio * 100).toFixed(digits)}%`;

export const sum = (items, key = 'n') => items.reduce((total, item) => total + item[key], 0);

// One rate with its interval, or null when n = 0 (rendered as "unavailable").
export const rate = (k, n) => {
  const interval = wilson(k, n);
  return interval ? { k, n, value: k / n, lower: interval.lower, upper: interval.upper } : null;
};

export const ciLabel = (r) => (r ? `95% CI ${pct(r.lower)}–${pct(r.upper)}` : '');

export const share = (part, whole) => (whole ? part / whole : 0);
