// "Records behind this" grouped by feature (owner, 2026-11-27). Pure: the record views (/api/functions → records)
// grouped by their feature key, the biggest known spend first and the no-key group last. A record with no cost
// adds nothing to its group's sum and lowers k; a group with no known cost has usd null, never 0.
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

const groupOf = (key, records) => {
  const known = records.map((r) => r.costUsd).filter(isNum);
  return { key, records, usd: known.length ? known.reduce((a, b) => a + b, 0) : null, k: known.length, n: records.length };
};

const keyOrder = (a, b) => {
  if ((a.key === null) !== (b.key === null)) return a.key === null ? 1 : -1;
  return (b.usd ?? -1) - (a.usd ?? -1) || String(a.key).localeCompare(String(b.key));
};

/** records → [{ key, records, usd, k, n }]; key null = no feature key. */
export const featureGroups = (records) => {
  const keys = [...new Set(records.map((r) => r.key ?? null))];
  return keys.map((key) => groupOf(key, records.filter((r) => (r.key ?? null) === key))).sort(keyOrder);
};
