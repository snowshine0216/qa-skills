// Pure formatting helpers. Wilson CI is reused from lib/stats (ADR-0049), not re-implemented,
// so serve the repository root and open /docs/2026-11-14-claim-ledger/prototype/.
import { wilson } from '../../../../lib/stats/wilson.mjs';

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPES[ch]);

export const pct = (ratio, digits = 0) => `${(ratio * 100).toFixed(digits)}%`;

export const usd = (value) => (value == null ? '—' : `$${value.toFixed(2)}`);

export const tokens = (n) => {
  if (n == null) return '—';
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  return n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n);
};

export const dur = (ms) => {
  if (ms == null) return '—';
  const minutes = Math.round(ms / 60000);
  if (minutes < 1) return `${Math.round(ms / 1000)}s`;
  const h = Math.floor(minutes / 60);
  return h ? `${h}h ${minutes % 60}m` : `${minutes}m`;
};

export const days = (value) => `${value.toFixed(1)} d`;

// One rate with its interval, or null when n = 0 (rendered as "nothing to measure").
export const rateOf = (k, n) => {
  const interval = wilson(k, n);
  return interval ? { k, n, value: k / n, lower: interval.lower, upper: interval.upper } : null;
};

export const ratioText = (pair) => {
  const [k, n] = pair ?? [0, 0];
  return n ? `${pct(k / n)} <small>${k}/${n}</small>` : '<span class="muted">—</span>';
};
