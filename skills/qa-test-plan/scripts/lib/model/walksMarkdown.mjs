// <feature-dir>/model/walks.md from a formal-walks/v1 record: a summary line, a case -> walks table, each walk as
// numbered steps a tester follows, and the target arrows no walk takes. Pure.

const TARGETS = { cases: 'the arrows coverage.md maps to cases', all: 'all base × feature arrows' };
const plural = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;
const cell = text => String(text).replace(/\|/g, '\\|');
const caseIds = value => (value ? value.split(',').map(id => id.trim()) : []);
const caseNumber = id => Number(/\d+/.exec(id)?.[0] ?? Number.MAX_SAFE_INTEGER);

function summary(record) {
  const steps = record.walks.reduce((sum, walk) => sum + walk.steps.length, 0);
  const missed = record.uncovered.length;
  const line = `${plural(record.walks.length, 'walk')}, ${plural(steps, 'step')}; they take ${record.coveredArrows} of `
    + `${record.targetArrows} target arrows (${TARGETS[record.target]}), at most ${record.maxSteps} steps a walk, `
    + `from a graph of ${plural(record.graphStates, 'state')}.`;
  if (missed === 0) return line;
  return `${line} ${plural(missed, 'target arrow')} ${missed === 1 ? 'is' : 'are'} not covered.`;
}

function caseTable(walks) {
  const byCase = new Map();
  for (const walk of walks) {
    for (const id of walk.steps.flatMap(step => caseIds(step.case))) {
      byCase.set(id, [...new Set([...(byCase.get(id) ?? []), walk.id])]);
    }
  }
  if (byCase.size === 0) return [];
  const ids = [...byCase.keys()].sort((a, b) => caseNumber(a) - caseNumber(b) || a.localeCompare(b));
  return ['## Cases', '', '| Case | Walks |', '|---|---|', ...ids.map(id => `| ${id} | ${byCase.get(id).join(', ')} |`), ''];
}

// The case ids when the step's arrow maps to cases; on an --all run every arrow is a target, so one with no case
// says so.
function note(step, target) {
  if (step.case) return ` (${step.case})`;
  return target === 'all' && step.arrow ? ' (arrow, no case)' : '';
}

function walkLines(walk, { target, maxSteps }, overLong) {
  const setUp = walk.fixture.length ? ` Set up: ${walk.fixture.map(f => `${f.path} = ${f.value}`).join(', ')}.` : '';
  const long = overLong.has(walk.id) ? ` Its first leg is longer than ${maxSteps} steps.` : '';
  const steps = walk.steps.map((step, k) => `${k + 1}. ${step.step} → ${step.to}${note(step, target)}`);
  return [`## ${walk.id}`, '', `Start: ${walk.start}.${setUp}${long}`, '', ...steps, ''];
}

function uncoveredLines(uncovered) {
  if (uncovered.length === 0) return [];
  const rows = uncovered.map(a => `| ${cell(a.from)} | ${cell(a.step)} | ${cell(a.to)} |`);
  return ['## Not covered', '', '| From | Step | To |', '|---|---|---|', ...rows, ''];
}

// overLongIds: the walks whose first leg passed maxSteps (walksSummary's overLong).
export function walksMarkdown(record, overLongIds) {
  const overLong = new Set(overLongIds);
  return [
    `# Model walks: ${record.module}`, '', summary(record), '',
    `Written by \`node skills/qa-test-plan/scripts/model-walks.mjs\` at ${record.at}; formal/walks.json holds the same walks.`, '',
    ...caseTable(record.walks),
    ...record.walks.flatMap(walk => walkLines(walk, record, overLong)),
    ...uncoveredLines(record.uncovered),
  ].join('\n');
}
