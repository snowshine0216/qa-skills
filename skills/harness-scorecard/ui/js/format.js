// Pure formatting helpers. Results arrive from the server with k, n, value and ci already computed.
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPES[ch]);

export const pct = (ratio, digits = 0) => `${(ratio * 100).toFixed(digits)}%`;

export const ciLabel = (ci) => (ci ? `95% CI ${pct(ci.lower)}–${pct(ci.upper)}` : '');

export const share = (part, whole) => (whole ? part / whole : 0);

export const tally = (items, keyOf) => items.reduce((acc, item) => ({ ...acc, [keyOf(item)]: (acc[keyOf(item)] ?? 0) + 1 }), {});
