// fixtureSources: every inventory source of the catalog must resolve to one inventory row, exactly.
import { describe, expect, it } from 'vitest';
import { resolveSources, sourceRefs } from '../../lib/formal/fixtureSources.mjs';

const noDeps = { kind: 'inventory', name: 'RPT_BCIN6386_NoDeps', folder_path: 'Shared Reports/BCIN-6386', object_type: 'report', object_id: 'DFA6E008E642F33F8DFDBF87B15E0243' };
const standard = { kind: 'inventory', name: 'RPT_BCIN6386_Standard', folder_path: 'Shared Reports/BCIN-6386', object_type: 'report', object_id: '16DD31EC8F4B6E5AB27CBD9F79C3DA42' };
const blank = { kind: 'builtin', name: 'Blank Report', path: 'Create New > Report > Blank Report' };

describe('sourceRefs', () => {
  it('lists each inventory source once with the fixtures that use it, and the builtin sources apart', () => {
    const catalog = { fixtures: [
      { id: 'F1', source: standard, extraSources: [{ ...noDeps, role: 'donor' }] },
      { id: 'F4', source: noDeps },
      { id: 'F7', source: blank },
    ] };
    expect(sourceRefs(catalog)).toEqual({
      inventory: [{ ...standard, fixtures: ['F1'] }, { ...noDeps, fixtures: ['F1', 'F4'] }],
      builtin: [{ ...blank, fixtures: ['F7'] }],
    });
  });
});

describe('resolveSources', () => {
  const rows = [
    { name: 'RPT_BCIN6386_NoDeps', folder_path: 'Shared Reports/BCIN-6386', object_type: 'report', object_id: 'DFA6E008E642F33F8DFDBF87B15E0243' },
    { name: 'rpt_bcin6386_standard', folder_path: 'shared reports/bcin-6386', object_type: 'report', object_id: '16DD31EC8F4B6E5AB27CBD9F79C3DA42' },
  ];

  it('matches on folder and name (case-insensitive, as the inventory merge key) and the same object id', () => {
    expect(resolveSources([noDeps, standard], rows)).toEqual({ resolved: [noDeps, standard], unresolved: [] });
  });

  it('leaves a source unresolved when the name is absent or the id differs', () => {
    const wrongId = { ...noDeps, object_id: '00000000000000000000000000000000' };
    const absent = { ...noDeps, name: 'RPT_Missing' };
    expect(resolveSources([wrongId, absent], rows)).toEqual({
      resolved: [],
      unresolved: [{ ...wrongId, reason: 'object_id differs (inventory DFA6E008E642F33F8DFDBF87B15E0243)' }, { ...absent, reason: 'not in the inventory' }],
    });
  });
});
