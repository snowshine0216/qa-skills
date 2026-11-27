// Violation classes from a Bombadil trace (`bombadil trace --json`, one state per line). Pure.
// A class is a property plus one normalised witness item; a violation that repeats on consecutive states is one
// occurrence. List witnesses (tracker.gone, dropReading.dropped) give one class per element, so a growing list adds
// classes instead of changing one.
import { createHash } from 'node:crypto';

const NO_WITNESS = '(no witness)';
const MAX_ITEM = 160;

const URL_RE = /(https?:\/\/[^\s?#()'"]+)(?:[?#][^\s()'"]*)?/g;
const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const HEX_ID_RE = /(?<![0-9A-Za-z])[0-9A-Fa-f]{32}(?![0-9A-Za-z])/g;
// A digit run that follows a letter belongs to a name (DMCost111, K53): kept.
const DIGITS_RE = /(?<![A-Za-z_\d])\d+/g;

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isSnapshotKey = key => key === 'snapshots' || key.endsWith('_snapshots');
const asText = v => (typeof v === 'string' ? v : JSON.stringify(v));
const unique = list => [...new Set(list)];
const escapeRe = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const ownWitness = (node, depth) => {
  const key = Object.keys(node).find(k => isSnapshotKey(k) && Array.isArray(node[k]));
  if (!key) return null;
  return { depth, snapshots: node[key], condition: typeof node.condition === 'string' ? node.condition : null };
};

const deeper = (a, b) => (!b ? a : !a || b.depth > a.depth ? b : a);

const childrenOf = node => (Array.isArray(node)
  ? node
  : Object.entries(node).filter(([k]) => !isSnapshotKey(k)).map(([, v]) => v));

// The innermost object holding a snapshots array (`snapshots`, `antecedent_snapshots`, ...) in any temporal shape.
const deepestWitness = (node, depth = 0) => {
  if (!isObject(node) && !Array.isArray(node)) return null;
  const own = isObject(node) ? ownWitness(node, depth) : null;
  return childrenOf(node).map(child => deepestWitness(child, depth + 1)).reduce(deeper, own);
};

// `tracker.current.gone.length === 0` names the field `gone` of the snapshot `tracker`.
const namedField = (condition, name) => {
  if (!condition || typeof name !== 'string') return null;
  const match = condition.match(new RegExp(`\\b${escapeRe(name)}\\.current\\.([A-Za-z_$][\\w$]*)`));
  return match?.[1] ?? null;
};

const valueItems = value => (Array.isArray(value) ? value.map(asText) : [asText(value)]);

const snapshotItems = ({ name, value }, condition) => {
  if (!isObject(value)) return valueItems(value);
  const field = namedField(condition, name);
  if (field && Object.hasOwn(value, field)) return valueItems(value[field]);
  const arrays = Object.values(value).filter(Array.isArray);
  return arrays.length ? arrays.flat().map(asText) : [asText(value)];
};

/** The witness snapshots' values of one violation, flattened to text items (duplicates removed). */
export function witnessItems(violation) {
  const witness = deepestWitness(violation);
  if (!witness) return [];
  return unique(witness.snapshots.filter(isObject).flatMap(s => snapshotItems(s, witness.condition)));
}

/** Ids, UUIDs, URL queries and free-standing numbers out; words and object names kept; at most 160 chars. */
export function normaliseItem(text) {
  return String(text)
    .replace(URL_RE, (_, base) => base)
    .replace(UUID_RE, '<uuid>')
    .replace(HEX_ID_RE, '<id>')
    .replace(DIGITS_RE, '#')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_ITEM);
}

/** A short stable hash (8 hex) of a normalised item. */
export function itemHash(item) {
  return createHash('sha256').update(item).digest('hex').slice(0, 8);
}

const keyOf = ({ property, item }) => `${property}\u0000${item}`;

const violationEntries = v => {
  const items = unique(witnessItems(v?.violation).map(normaliseItem));
  return (items.length ? items : [NO_WITNESS]).map(item => ({ property: String(v?.name), item }));
};

const stateEntries = state => {
  const entries = (state?.metadata?.violations ?? []).flatMap(violationEntries);
  return [...new Map(entries.map(e => [keyOf(e), e])).values()];
};

const millis = state => Math.round((state?.metadata?.timestamp ?? 0) / 1000);

const advance = (cls, entry, at, continuing) => {
  if (!cls) {
    const id = `${entry.property}:${itemHash(entry.item)}`;
    return { id, ...entry, first: at.index, firstAtMs: at.ms, occurrences: 1, last: at.index };
  }
  return { ...cls, occurrences: cls.occurrences + (continuing ? 0 : 1), last: at.index };
};

const step = ({ classes, active }, state) => {
  const entries = stateEntries(state);
  const at = { index: state.index, ms: millis(state) };
  const next = entries.reduce((acc, e) => {
    const key = keyOf(e);
    return { ...acc, [key]: advance(acc[key], e, at, active.has(key)) };
  }, classes);
  return { classes: next, active: new Set(entries.map(keyOf)) };
};

/** Violation classes of a trace's states: [{ id, property, item, first, firstAtMs, occurrences, last }] by first. */
export function classesOf(states) {
  const { classes } = states.reduce(step, { classes: {}, active: new Set() });
  return Object.values(classes).sort((a, b) => a.first - b.first);
}
