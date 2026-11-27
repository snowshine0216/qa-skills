import { describe, it, expect } from 'vitest';
import { runFolderName, copyName, deletionPlan } from '../lib/runFolder.mjs';

const RUN = 'R'.repeat(32);
const OTHER = 'O'.repeat(32);

describe('runFolderName', () => {
  it('uses the run id as the folder name', () => {
    expect(runFolderName('20261127-1015')).toBe('20261127-1015');
  });
  it('replaces characters a folder name cannot hold', () => {
    expect(runFolderName('a/b:c"d')).toBe('a_b_c_d');
  });
  it('rejects an empty run id', () => {
    expect(() => runFolderName('')).toThrow(/run id/);
    expect(() => runFolderName(undefined)).toThrow(/run id/);
  });
});

describe('copyName', () => {
  it('joins prefix, number and the sanitised source name', () => {
    expect(copyName('XPL_20261127-1015', 'Unit Sales [Paged]', 2)).toBe('XPL_20261127-1015_2_Unit Sales _Paged_');
  });
  it('is cut to 200 characters', () => {
    const name = copyName('XPL_x', 'n'.repeat(400), 1);
    expect(name).toHaveLength(200);
    expect(name.startsWith('XPL_x_1_n')).toBe(true);
  });
  it('differs by number for the same source', () => {
    expect(copyName('XPL_x', 'A', 1)).not.toBe(copyName('XPL_x', 'A', 2));
  });
  it('rejects a missing prefix or a non-integer number', () => {
    expect(() => copyName('', 'A', 1)).toThrow(/prefix/);
    expect(() => copyName('XPL', 'A', 1.5)).toThrow(/number/);
  });
});

describe('deletionPlan', () => {
  const under = (id, extra = []) => ({ id, type: 3, name: id, ancestors: [{ id: 'ROOT' }, ...extra, { id: RUN }] });

  it('deletes items whose ancestors include the run folder', () => {
    const plan = deletionPlan({ folderId: RUN, items: [under('A')] });
    expect(plan).toEqual({ delete: [{ id: 'A', type: 3 }], refuse: [] });
  });
  it('refuses items outside the run folder', () => {
    const items = [{ id: 'B', type: 3, name: 'B', ancestors: [{ id: OTHER }] }];
    expect(deletionPlan({ folderId: RUN, items })).toEqual({ delete: [], refuse: [{ id: 'B', reason: 'not under the run folder' }] });
  });
  it('refuses items with no ancestors, no type, or the run folder itself', () => {
    const items = [
      { id: 'C', type: 3, name: 'C' },
      { id: 'D', name: 'D', ancestors: [{ id: RUN }] },
      { id: RUN, type: 8, name: 'run', ancestors: [{ id: 'ROOT' }] },
    ];
    expect(deletionPlan({ folderId: RUN, items }).refuse).toEqual([
      { id: 'C', reason: 'not under the run folder' },
      { id: 'D', reason: 'no type' },
      { id: RUN, reason: 'the run folder itself' },
    ]);
  });
  it('deletes deeper items first so a subfolder is empty before it goes', () => {
    const sub = { id: 'SUB', type: 8, name: 'sub', ancestors: [{ id: RUN }] };
    const inner = { id: 'IN', type: 3, name: 'in', ancestors: [{ id: RUN }, { id: 'SUB' }] };
    expect(deletionPlan({ folderId: RUN, items: [sub, inner] }).delete.map(item => item.id)).toEqual(['IN', 'SUB']);
  });
  it('does not change its input', () => {
    const items = Object.freeze([Object.freeze(under('A'))]);
    expect(() => deletionPlan({ folderId: RUN, items })).not.toThrow();
  });
  it('rejects a missing folder id', () => {
    expect(() => deletionPlan({ folderId: '', items: [] })).toThrow(/folder id/);
  });
});
