// Pure formatting helpers. Results arrive from the server with k, n, value and ci already computed.
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPES[ch]);

export const pct = (ratio, digits = 0) => `${(ratio * 100).toFixed(digits)}%`;

export const ciLabel = (ci) => (ci ? `95% CI ${pct(ci.lower)}–${pct(ci.upper)}` : '');

export const share = (part, whole) => (whole ? part / whole : 0);

export const tally = (items, keyOf) => items.reduce((acc, item) => ({ ...acc, [keyOf(item)]: (acc[keyOf(item)] ?? 0) + 1 }), {});

const USD = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const usd = (amount) => USD.format(amount);

export const whole = (n) => Math.round(n).toLocaleString('en-US');

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// Reported AI active time: 45 s, 35 min, 4.1 h (never estimated; SPEC-by-function §4).
export const duration = (ms) => {
  if (ms < 60_000) return `${Math.round(ms / 1000)} s`;
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)} min`;
  return `${(ms / 3_600_000).toFixed(1)} h`;
};

// Turnaround days: 0 d, 1.5 d.
export const days = (n) => `${Number.isInteger(n) ? n : n.toFixed(1)} d`;

// Token counts: 950, 6.0k, 2.4M.
export const compactCount = (n) => {
  if (n < 999.5) return String(Math.round(n));
  if (n < 999_500) return `${(n / 1e3).toFixed(1)}k`;
  return `${(n / 1e6).toFixed(1)}M`;
};
