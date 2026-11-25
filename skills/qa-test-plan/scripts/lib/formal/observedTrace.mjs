// formal-observed/v1: one observed screen state per JSON line, { i, t, action, obs }. Pure.
// obs holds only the fields the observer could read; a missing field is not checked against the model.
// A value is a string, a boolean or a list of strings (a set of units); field names are TLA+ identifiers.
export const OBSERVED = 'formal-observed/v1';

const IDENT = /^[A-Za-z][A-Za-z0-9_]*$/;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;

const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isValue = value => typeof value === 'string' || typeof value === 'boolean'
  || (Array.isArray(value) && value.every(item => typeof item === 'string'));
const strings = value => (Array.isArray(value) ? value : [value]).filter(item => typeof item === 'string');

function fieldProblems(name, value) {
  if (!IDENT.test(name)) return [`obs field "${name}" is not a TLA+ identifier`];
  if (!isValue(value)) return [`obs.${name} must be a string, a boolean or a list of strings`];
  return strings(value).some(text => CONTROL.test(text)) ? [`obs.${name} has a control character`] : [];
}

function recordProblems(record, index) {
  if (!isPlainObject(record)) return ['not an object'];
  const { i, t = null, action = null, obs } = record;
  return [
    ...(i === index ? [] : [`i must be ${index}`]),
    ...(t === null || Number.isFinite(t) ? [] : ['t must be a number or null']),
    ...(action === null || typeof action === 'string' ? [] : ['action must be a string or null']),
    ...(isPlainObject(obs) ? Object.entries(obs).flatMap(([name, value]) => fieldProblems(name, value))
      : ['obs must be an object']),
  ];
}

const tryJson = text => { try { return { value: JSON.parse(text) }; } catch { return null; } };

function readLine(text, index, number) {
  const parsed = tryJson(text);
  if (!parsed) return { problems: [`line ${number}: not JSON`] };
  const problems = recordProblems(parsed.value, index).map(problem => `line ${number}: ${problem}`);
  if (problems.length > 0) return { problems };
  const { i, t = null, action = null, obs } = parsed.value;
  return { line: { i, t, action, obs }, problems: [] };
}

// The lines of an observed trace and every problem found; lines is empty when there is any problem.
export function parseObserved(text) {
  const rows = String(text ?? '').split('\n').map((body, n) => ({ body: body.trim(), number: n + 1 }))
    .filter(row => row.body !== '');
  if (rows.length === 0) return { lines: [], problems: ['the observed trace has no lines'] };
  const read = rows.map((row, index) => readLine(row.body, index, row.number));
  const problems = read.flatMap(item => item.problems);
  return { lines: problems.length > 0 ? [] : read.map(item => item.line), problems };
}

export function serializeObserved(lines) {
  return lines.map(({ i, t, action, obs }) => `${JSON.stringify({ i, t, action, obs })}\n`).join('');
}
