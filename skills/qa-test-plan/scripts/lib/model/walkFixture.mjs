// A walk's fixture: the variables where its start state differs from the other start states, so a tester knows
// what to set up before step 1. Looks one level into records; a sequence or a set is one value. Pure.

const show = value => JSON.stringify(value);

// parseStateLabel reads a record as an object with named fields and a sequence as an object keyed 1..n.
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).some(key => !/^\d+$/.test(key));

function differs(value, others, read) {
  return others.some(other => show(read(other)) !== show(value));
}

function fieldsOf(name, value, others) {
  if (!isRecord(value)) return differs(value, others, o => o?.[name]) ? [{ path: name, value: show(value) }] : [];
  return Object.entries(value).filter(([field, inner]) => differs(inner, others, o => o?.[name]?.[field]))
    .map(([field, inner]) => ({ path: `${name}.${field}`, value: show(inner) }));
}

// startVars: the walk's start state; otherStartVars: the other start states' variables.
export function startFixture(startVars, otherStartVars) {
  return Object.entries(startVars).flatMap(([name, value]) => fieldsOf(name, value, otherStartVars));
}
