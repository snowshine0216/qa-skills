// Model walks: a few short paths through the concrete state graph, from start states, that together take every
// target arrow they can reach. Greedy: each walk starts where a target is nearest, then keeps taking the nearest
// remaining target until the next one would pass maxSteps. Pure; the search is in walkGraph.mjs.
import { indexGraph, nearestTarget } from './walkGraph.mjs';

// The start state whose nearest remaining target is closest (first start state on a tie), with that path.
function bestStart(graph, starts, remaining) {
  return starts.reduce((best, start) => {
    const path = nearestTarget(graph, start, remaining);
    return path && (!best || path.length < best.path.length) ? { start, path } : best;
  }, null);
}

// The target table after taking a path: a copy with each arrow the path takes cleared.
function take(graph, path, remaining) {
  const next = Uint8Array.from(remaining);
  for (const e of path) if (graph.edgeKey[e] >= 0) next[graph.edgeKey[e]] = 0;
  return next;
}

// A walk's first leg is always taken, even past maxSteps (overLong), so every walk covers a target.
// Returns the walk and the target table left after it.
function walkFrom(graph, { start, path: first }, remaining, maxSteps) {
  const edges = [...first];
  let left = take(graph, first, remaining);
  for (;;) {
    const path = nearestTarget(graph, graph.edgeTo[edges[edges.length - 1]], left);
    if (!path || edges.length + path.length > maxSteps) break;
    edges.push(...path);
    left = take(graph, path, left);
  }
  return { walk: { start, edges, overLong: first.length > maxSteps }, remaining: left };
}

function greedyWalks(graph, starts, remaining, maxSteps) {
  const first = bestStart(graph, starts, remaining);
  if (!first) return [];
  const { walk, remaining: left } = walkFrom(graph, first, remaining, maxSteps);
  return [walk, ...greedyWalks(graph, starts, left, maxSteps)];
}

// Reader labels for each step; newArrow marks the first step of any walk that takes an arrow.
function describe(graph, walks, { nodes, labelOf, stepOf, targetKeys }) {
  const seen = new Set();
  const varsAt = i => nodes.get(graph.ids[i]).vars;
  const stepAt = e => {
    const key = graph.edgeKey[e] >= 0 ? graph.keys[graph.edgeKey[e]] : null;
    const newArrow = key !== null && !seen.has(key);
    if (key !== null) seen.add(key);
    const [from, to, action] = [graph.edgeFrom[e], graph.edgeTo[e], graph.action[e]];
    const label = stepOf(action, varsAt(from), varsAt(to));
    return { from: graph.ids[from], to: graph.ids[to], action, step: label ?? `[${action}]`, state: labelOf(varsAt(to)),
      key, target: key !== null && targetKeys.has(key), newArrow };
  };
  return walks.map(({ start, edges, overLong }) => ({
    start: graph.ids[start], startState: labelOf(varsAt(start)), overLong, steps: edges.map(stepAt),
  }));
}

// nodes: id -> { vars, start }; edges: [{ from, to, action }]; arrowKeyOf(edge): the arrow key or null;
// targetKeys: a Set of arrow keys. Returns { walks, uncovered } (uncovered: target keys, in targetKeys order).
export function buildWalks({ nodes, edges, labelOf, stepOf, arrowKeyOf, targetKeys, maxSteps }) {
  const graph = { ...indexGraph({ nodes, edges, arrowKeyOf }), action: edges.map(e => e.action) };
  const remaining = Uint8Array.from(graph.keys, key => (targetKeys.has(key) ? 1 : 0));
  const starts = graph.ids.flatMap((id, i) => (nodes.get(id).start ? [i] : []));
  const walks = describe(graph, greedyWalks(graph, starts, remaining, maxSteps), { nodes, labelOf, stepOf, targetKeys });
  const covered = new Set(walks.flatMap(walk => walk.steps.map(step => step.key)));
  return { walks, uncovered: [...targetKeys].filter(key => !covered.has(key)) };
}
