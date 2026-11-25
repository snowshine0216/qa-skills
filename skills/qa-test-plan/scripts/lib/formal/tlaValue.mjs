// TLA+ values for trace validation. Pure.
// renderValue / renderRecord: an observed value (string, boolean, string list = set) as TLA+ text.
// parseTlaValue: a value as TLC prints it (records, sets, sequences, strings, integers, booleans) as plain data;
// sets and sequences both come back as arrays.

const escape = text => text.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

export function renderValue(value) {
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (Array.isArray(value)) return `{${[...new Set(value)].sort().map(renderValue).join(', ')}}`;
  return `"${escape(String(value))}"`;
}

export function renderRecord(obs) {
  const fields = Object.entries(obs);
  if (fields.length === 0) return '[f \\in {} |-> TRUE]';
  return `[${fields.map(([name, value]) => `${name} |-> ${renderValue(value)}`).join(', ')}]`;
}

const TOKEN = /\s*("(?:[^"\\]|\\.)*"|-?\d+|[A-Za-z_]\w*|\|->|<<|>>|[[\]{},])/y;

// The tokens of text in order; the sticky pattern stops at the first character no token starts with.
function tokenize(text) {
  const pattern = new RegExp(TOKEN.source, 'y');
  const tokens = [];
  let end = 0;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    tokens.push(match[1]);
    end = pattern.lastIndex;
  }
  if (text.slice(end).trim() !== '') throw new Error(`cannot read the TLA+ value: ${text.slice(0, 80)}`);
  return tokens;
}

const fail = tokens => { throw new Error(`cannot read the TLA+ value near "${tokens.slice(0, 6).join(' ')}"`); };

// Items separated by commas up to the closing token; each item is read by readItem(at) -> { value, at }.
function readList(tokens, at, close, readItem) {
  if (tokens[at] === close) return { value: [], at: at + 1 };
  const first = readItem(at);
  const more = tokens[first.at] === ',' ? readList(tokens, first.at + 1, close, readItem) : null;
  if (more) return { value: [first.value, ...more.value], at: more.at };
  if (tokens[first.at] !== close) fail(tokens.slice(first.at));
  return { value: [first.value], at: first.at + 1 };
}

function readField(tokens, at) {
  if (!/^[A-Za-z_]\w*$/.test(tokens[at] ?? '') || tokens[at + 1] !== '|->') fail(tokens.slice(at));
  const { value, at: next } = readAt(tokens, at + 2);
  return { value: [tokens[at], value], at: next };
}

function readAtom(token, tokens, at) {
  if (token === 'TRUE' || token === 'FALSE') return { value: token === 'TRUE', at: at + 1 };
  if (/^-?\d+$/.test(token)) return { value: Number(token), at: at + 1 };
  if (/^"/.test(token)) return { value: token.slice(1, -1).replace(/\\(.)/g, '$1'), at: at + 1 };
  return fail(tokens.slice(at));
}

function readAt(tokens, at) {
  const token = tokens[at];
  if (token === undefined) return fail(['<end>']);
  if (token === '{') return readList(tokens, at + 1, '}', next => readAt(tokens, next));
  if (token === '<<') return readList(tokens, at + 1, '>>', next => readAt(tokens, next));
  if (token === '[') {
    const { value, at: next } = readList(tokens, at + 1, ']', field => readField(tokens, field));
    return { value: Object.fromEntries(value), at: next };
  }
  return readAtom(token, tokens, at);
}

export function parseTlaValue(text) {
  try {
    const tokens = tokenize(String(text));
    const { value, at } = readAt(tokens, 0);
    if (at !== tokens.length) fail(tokens.slice(at));
    return value;
  } catch (error) {
    throw new Error(error.message.startsWith('cannot read') ? error.message : `cannot read the TLA+ value: ${error.message}`);
  }
}
