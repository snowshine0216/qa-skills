import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { readGraph } from '../../lib/model/graphIo.mjs';

// A dump in TLC 2.19's -dump dot,actionlabels shape: one start state (style = filled), one plain state, two steps.
const DOT = [
  'strict digraph DiskGraph {',
  String.raw`-176 [label="/\\ x = 0\n/\\ s = {}",style = filled]`,
  String.raw`8887 [label="/\\ x = 1\n/\\ s = {\"a\"}"];`,
  '-176 -> 8887 [label="YouAdd",color="black",fontcolor="black"];',
  '8887 -> -176 [label="YouUndo",color="black",fontcolor="black"];',
  '}',
].join('\n');

const scratch = mkdtempSync(join(tmpdir(), 'graph-io-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

describe('readGraph', () => {
  it('reads each state with its variables and start flag, and the steps in file order', async () => {
    const file = join(scratch, 'graph.dot');
    writeFileSync(file, DOT);
    const { nodes, edges } = await readGraph(file);
    expect([...nodes.entries()]).toEqual([
      ['-176', { vars: { x: 0, s: [] }, start: true }],
      ['8887', { vars: { x: 1, s: ['a'] }, start: false }],
    ]);
    expect(edges).toEqual([
      { from: '-176', to: '8887', action: 'YouAdd' },
      { from: '8887', to: '-176', action: 'YouUndo' },
    ]);
  });
});
