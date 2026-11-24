// Reads a TLA+ value as TLC prints it and projects it the way statechart hands values to a view:
// records and functions become objects (tuples keyed "1".."n"), sets and intervals become arrays,
// model values become their names. Pure.

const TOKEN = /\s*("(?:[^"\\]|\\.)*"|<<|>>|\|->|:>|@@|\.\.|[[\]{}(),]|-?\d+|\w+)/y;
const ESCAPES = { '"': '"', '\\': '\\', n: '\n', t: '\t', r: '\r', f: '\f' };

const unreadable = text => new Error(`cannot read TLA+ value "${text.slice(0, 60)}"`);

function tokenize(text) {
  const tokens = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    if (!text.slice(TOKEN.lastIndex).trim()) break;
    const at = TOKEN.lastIndex;
    const match = TOKEN.exec(text);
    if (!match) throw unreadable(text.slice(at));
    tokens.push(match[1]);
  }
  return tokens;
}

const unquote = token => token.slice(1, -1).replace(/\\(.)/g, (_, c) => ESCAPES[c] ?? c);
const keyOf = key => (typeof key === 'object' ? JSON.stringify(key) : String(key));
const range = (lo, hi) => Array.from({ length: Math.max(hi - lo + 1, 0) }, (_, k) => lo + k);

// Each reader takes the tokens and a position and returns [value, next position].
function items(tokens, at, close, item, fail) {
  if (tokens[at] === close) return [[], at + 1];
  const read = (acc, pos) => {
    const [value, next] = item(tokens, pos);
    if (tokens[next] === close) return [[...acc, value], next + 1];
    if (tokens[next] !== ',') fail();
    return read([...acc, value], next + 1);
  };
  return read([], at);
}

function readValue(tokens, at, fail) {
  const value = (t, pos) => readValue(t, pos, fail);
  const token = tokens[at] ?? fail();
  if (token === 'TRUE' || token === 'FALSE') return [token === 'TRUE', at + 1];
  if (token === '{') return items(tokens, at + 1, '}', value, fail);
  if (token === '<<') {
    const [values, next] = items(tokens, at + 1, '>>', value, fail);
    return [Object.fromEntries(values.map((v, k) => [String(k + 1), v])), next];
  }
  if (token === '[') return readRecord(tokens, at + 1, fail);
  if (token === '(') return readPairs(tokens, at + 1, fail);
  if (token.startsWith('"')) return [unquote(token), at + 1];
  if (/^-?\d+$/.test(token)) return readNumber(tokens, at, fail);
  if (/^\w*[A-Za-z]\w*$/.test(token)) return [token, at + 1];
  return fail();
}

function readNumber(tokens, at, fail) {
  const lo = Number(tokens[at]);
  if (tokens[at + 1] !== '..') return [lo, at + 1];
  const hi = tokens[at + 2];
  if (!/^-?\d+$/.test(hi ?? '')) fail();
  return [range(lo, Number(hi)), at + 3];
}

function readRecord(tokens, at, fail) {
  const field = (t, pos) => {
    if (!/^\w+$/.test(t[pos] ?? '') || t[pos + 1] !== '|->') fail();
    const [value, next] = readValue(t, pos + 2, fail);
    return [[t[pos], value], next];
  };
  const [fields, next] = items(tokens, at, ']', field, fail);
  return [Object.fromEntries(fields), next];
}

function readPairs(tokens, at, fail) {
  const read = (acc, pos) => {
    const [key, afterKey] = readValue(tokens, pos, fail);
    if (tokens[afterKey] !== ':>') fail();
    const [value, next] = readValue(tokens, afterKey + 1, fail);
    const pairs = [...acc, [keyOf(key), value]];
    if (tokens[next] === '@@') return read(pairs, next + 1);
    if (tokens[next] !== ')') fail();
    return [Object.fromEntries(pairs), next + 1];
  };
  return read([], at);
}

export function parseTlaValue(text) {
  const fail = () => { throw unreadable(text); };
  const tokens = tokenize(text);
  const [value, next] = readValue(tokens, 0, fail);
  if (next !== tokens.length) fail();
  return value;
}
