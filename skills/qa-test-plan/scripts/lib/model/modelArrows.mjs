// Base x feature arrows: the reader-level steps a feature module adds to the base model. Pure.

const keyOf = ({ from, step, to }) => [from, step, to].join('\u0000');
const byFields = (a, b) => a.from.localeCompare(b.from) || a.step.localeCompare(b.step) || a.to.localeCompare(b.to);

// An arrow is a step the feature view shows between two different states, taken by a feature action or
// touching a state the feature view labels differently from the base view. Hidden steps (null label) and
// steps that stay in one state are left out, as statechart's chart leaves them out.
export function arrowOf(edge, { varsOf, featureState, baseState, featureStep, isBaseAction }) {
  const fromVars = varsOf(edge.from);
  const toVars = varsOf(edge.to);
  const step = featureStep(edge.action, fromVars, toVars);
  if (step === null || step === undefined) return null;
  const from = featureState(fromVars);
  const to = featureState(toVars);
  if (from === to) return null;
  const touchesFeature = !isBaseAction(edge.action) || from !== baseState(fromVars) || to !== baseState(toVars);
  return touchesFeature ? { from, step, to } : null;
}

export function modelArrows({ edges, ...views }) {
  const unique = new Map();
  for (const edge of edges) {
    const arrow = arrowOf(edge, views);
    if (arrow && !unique.has(keyOf(arrow))) unique.set(keyOf(arrow), arrow);
  }
  return [...unique.values()].sort(byFields);
}

export const arrowKey = keyOf;

const stripComments = text => text.replace(/\(\*[\s\S]*?\*\)/g, ' ').replace(/\\\*.*$/gm, ' ');
const endsBlock = line => /^(\w+\s*(\([^)]*\))?\s*==|-{4,}|={4,})/.test(line);

// The action names the base module's BaseNext lists: the leading name of each disjunct, comments removed.
// The block runs to the next top-level definition or module separator.
export function baseActionNames(tlaText) {
  const lines = tlaText.split('\n');
  const start = lines.findIndex(line => /^BaseNext\s*==/.test(line));
  if (start < 0) throw new Error('the base module has no BaseNext definition');
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(endsBlock);
  const body = [lines[start].replace(/^BaseNext\s*==/, ''), ...(end < 0 ? rest : rest.slice(0, end))].join('\n');
  return stripComments(body).split('\\/').map(part => /^\s*(\w+)/.exec(part)?.[1]).filter(Boolean);
}
