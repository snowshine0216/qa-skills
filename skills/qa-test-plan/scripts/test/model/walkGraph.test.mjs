import { describe, expect, it } from 'vitest';
import { indexGraph, nearestTarget } from '../../lib/model/walkGraph.mjs';

const nodes = new Map(['a', 'b', 'c'].map(id => [id, { vars: {}, start: id === 'a' }]));
const edges = [
  { from: 'b', to: 'c', key: 'bc' },
  { from: 'a', to: 'b', key: null },
  { from: 'a', to: 'c', key: 'ac' },
  { from: 'c', to: 'a', key: 'bc' },
];
const graph = indexGraph({ nodes, edges, arrowKeyOf: e => e.key });

describe('indexGraph', () => {
  it('numbers states and arrow keys, and keeps each state\'s edges in edge order', () => {
    expect(graph.ids).toEqual(['a', 'b', 'c']);
    expect(graph.keys).toEqual(['bc', 'ac']);
    expect([...graph.edgeKey]).toEqual([0, -1, 1, 0]);
    expect([...graph.offsets]).toEqual([0, 2, 3, 4]);
    expect([...graph.adj]).toEqual([1, 2, 0, 3]);
  });
});

describe('nearestTarget', () => {
  it('returns the edges of the shortest path that ends on a target arrow', () => {
    expect(nearestTarget(graph, 0, Uint8Array.of(1, 0))).toEqual([1, 0]);
    expect(nearestTarget(graph, 0, Uint8Array.of(1, 1))).toEqual([2]);
  });

  it('returns null when no target is reachable', () => {
    expect(nearestTarget(graph, 0, Uint8Array.of(0, 0))).toBeNull();
  });
});
