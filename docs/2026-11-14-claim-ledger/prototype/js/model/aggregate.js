// Pure aggregation over claim units: one stat per metric, and grouped breakdowns.
import { rate } from '../format.js';
import { RECORDED_MODELS } from '../data/catalog.js';

export const DIM_LABELS = Object.freeze({ project: 'Jira project', view: 'Jenkins view', job: 'Jenkins job', model: 'Model', week: 'Week starting' });

export const statOf = (metric, units) => {
  if (metric.kind === 'count') return { kind: 'count', count: units.length };
  const settled = units.filter((u) => u.hit !== null);
  const k = settled.filter((u) => u.hit).length;
  return { kind: 'rate', r: rate(k, settled.length), k, n: settled.length, pending: units.length - settled.length };
};

const groupUnits = (units, dim) =>
  units.reduce((groups, u) => {
    const key = u[dim] ?? '—';
    return { ...groups, [key]: [...(groups[key] ?? []), u] };
  }, {});

const sortKey = (row) => (row.stat.kind === 'count' ? row.stat.count : row.stat.n);

// Rows sorted by size (count, or settled n for rates), then by key. Weeks sort by date.
export const breakdown = (metric, units, dim) =>
  Object.entries(groupUnits(units, dim))
    .map(([key, groupRows]) => ({ key, stat: statOf(metric, groupRows) }))
    .sort((a, b) => (dim === 'week' ? a.key.localeCompare(b.key) : sortKey(b) - sortKey(a) || a.key.localeCompare(b.key)));

export const modelKnownShare = (units) => {
  const known = units.filter((u) => RECORDED_MODELS.has(u.model)).length;
  return { known, total: units.length };
};
