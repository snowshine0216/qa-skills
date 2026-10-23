import { maskMarkdown } from './markdown.mjs';

function updateLast(steps, update) {
  return [...steps.slice(0, -1), update(steps.at(-1))];
}

function continueText(state, text) {
  if (!state.steps.length) return state.pre === null ? state : { ...state, pre: `${state.pre}\n${text}` };
  const steps = updateLast(state.steps, step => {
    if (!step.expected.length) return { ...step, text: `${step.text}\n${text}` };
    return { ...step, expected: [...step.expected.slice(0, -1), `${step.expected.at(-1)}\n${text}`] };
  });
  return { ...state, steps };
}

function readLine(state, line) {
  const pre = /^Pre:\s*(.+)$/.exec(line);
  if (pre) return { ...state, pre: pre[1] };
  const step = /^(\d+)\.\s+(.+)$/.exec(line);
  if (step) return { ...state, steps: [...state.steps, { number: Number(step[1]), text: step[2], expected: [] }] };
  const expected = /^\s*→\s*(.+)$/.exec(line);
  if (expected && state.steps.length) {
    return { ...state, steps: updateLast(state.steps, last => ({ ...last, expected: [...last.expected, expected[1]] })) };
  }
  if (/^\s+\S/.test(line)) return continueText(state, line.trim());
  return state;
}

export function parseDetails(block) {
  const { pre, steps } = maskMarkdown(block).split('\n').slice(1).reduce(readLine, { pre: null, steps: [] });
  return { pre, steps, expected: steps.flatMap(step => step.expected) };
}
