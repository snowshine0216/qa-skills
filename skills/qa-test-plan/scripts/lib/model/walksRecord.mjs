// <feature-dir>/formal/walks.json (formal-walks/v1) from built walks, and the CLI's one-line summary. Pure.
import { startFixture } from './walkFixture.mjs';

export const WALKS_SCHEMA = 'formal-walks/v1';

// arrowKey (modelArrows.mjs) joins from, step and to with NUL.
const arrowFromKey = key => {
  const [from, step, to] = key.split('\u0000');
  return { from, step, to };
};

const walkId = index => `W${index + 1}`;

function fixtureOf(nodes, start) {
  const others = [...nodes].filter(([id, node]) => node.start && id !== start).map(([, node]) => node.vars);
  return startFixture(nodes.get(start).vars, others);
}

const stepRecord = caseOf => ({ step, state, key, newArrow }) => ({
  step, to: state, arrow: key !== null, newArrow, case: key === null ? null : caseOf(key),
});

// caseOf(key): the coverage.md "Covered by" value when it names cases, else null.
export function walksRecord({ at, module, target, maxSteps, graphStates, nodes, targetKeys, built, caseOf }) {
  return {
    schema: WALKS_SCHEMA, at, module, target, maxSteps, graphStates,
    targetArrows: targetKeys.size,
    coveredArrows: targetKeys.size - built.uncovered.length,
    walks: built.walks.map((walk, index) => ({
      id: walkId(index), fixture: fixtureOf(nodes, walk.start), start: walk.startState, steps: walk.steps.map(stepRecord(caseOf)),
    })),
    uncovered: built.uncovered.map(arrowFromKey),
  };
}

export function walksSummary(record, built, wallMs) {
  return {
    ok: record.uncovered.length === 0,
    module: record.module,
    target: record.target,
    walks: record.walks.length,
    steps: record.walks.reduce((sum, walk) => sum + walk.steps.length, 0),
    targetArrows: record.targetArrows,
    coveredArrows: record.coveredArrows,
    uncovered: record.uncovered.length,
    overLong: built.walks.flatMap((walk, index) => (walk.overLong ? [walkId(index)] : [])),
    maxSteps: record.maxSteps,
    graphStates: record.graphStates,
    wallMs,
  };
}
