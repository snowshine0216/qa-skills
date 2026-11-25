// Fixture parts: source, inventory record shape, grid definition and the F8 unit map.
import { describe, expect, it } from 'vitest';
import { definitionProblems, recordProblems, sourceProblems, unitMapProblems } from '../../lib/formal/fixtureParts.mjs';

const ctx = { laneFolder: 'Profiles/{lane} ({lane})/My Reports', project: 'MicroStrategy Tutorial', copyName: 'RPT_FORMAL_F8_minimal' };
const record = {
  name: 'RPT_FORMAL_F8_minimal', object_type: 'report', object_id: null, folder_path: ctx.laneFolder, project: ctx.project,
  capabilities: ['one-attribute-one-metric'], open_url: null, source: 'created', created_by_run: 'formal-integration-T3.5',
  feature_tags: ['BCIN-6386', 'formal-backtest'],
};

describe('sourceProblems', () => {
  it('accepts an inventory source with a 32-hex object id and a builtin source with none', () => {
    expect(sourceProblems({ kind: 'inventory', name: 'R', folder_path: 'Shared Reports/X', object_type: 'report', object_id: '0D43B3765D4B04E09D438FA611B6A7EA' })).toEqual([]);
    expect(sourceProblems({ kind: 'builtin', name: 'Blank Report', path: 'Create New > Report > Blank Report' })).toEqual([]);
  });

  it('rejects a missing source, a short id, an unknown type and a builtin with an id', () => {
    expect(sourceProblems(undefined)).toEqual(['source must be an inventory or builtin source']);
    expect(sourceProblems({ kind: 'inventory', name: 'R', folder_path: 'F', object_type: 'cube', object_id: 'ABC' })).toEqual([
      'source object_id must be 32 upper-case hex characters', 'source object_type must be report or template',
    ]);
    expect(sourceProblems({ kind: 'builtin', name: 'Blank Report', path: 'p', object_id: 'X' })).toEqual(['builtin source must not carry an object_id']);
  });
});

describe('recordProblems', () => {
  it('accepts a record the inventory record verb takes', () => {
    expect(recordProblems(record, ctx)).toEqual([]);
  });

  it('rejects a record the inventory would refuse (blank name) and one that drifts from the catalog', () => {
    expect(recordProblems({ ...record, name: ' ' }, ctx)).toEqual(expect.arrayContaining([
      expect.stringMatching(/inventory refuses the record: INVENTORY_OBJECT_INVALID/), 'record.name must equal the copy name',
    ]));
    expect(recordProblems({ ...record, folder_path: 'Shared Reports', source: 'scanned', object_id: 'x' }, ctx)).toEqual([
      'record.folder_path must be the lane folder', 'record.source must be created', 'record.object_id must be null until the copy is built',
    ]);
  });

  it('requires capabilities and the BCIN-6386 and formal-backtest feature tags', () => {
    expect(recordProblems({ ...record, capabilities: [], feature_tags: ['x'] }, ctx)).toEqual([
      'record.capabilities must list strings', 'record.feature_tags must include BCIN-6386 and formal-backtest',
    ]);
  });
});

describe('definitionProblems', () => {
  const definition = { pageBy: [], rows: ['Category'], columns: ['Metric Names'], metrics: ['Revenue'], reportObjects: ['Category', 'Revenue'] };

  it('accepts a grid whose objects are all in Report Objects', () => {
    expect(definitionProblems(definition)).toEqual([]);
  });

  it('rejects a grid object missing from Report Objects', () => {
    expect(definitionProblems({ ...definition, reportObjects: ['Revenue'] })).toEqual(['definition: Category is in the grid but not in reportObjects']);
  });
});

describe('unitMapProblems (F8 matches the model units A and M)', () => {
  const definition = { pageBy: [], rows: ['Category'], columns: ['Metric Names'], metrics: ['Revenue'], reportObjects: ['Category', 'Revenue'] };
  const unitMap = { Category: 'A', Revenue: 'M', 'Metric Names': 'M' };

  it('accepts exactly one attribute and one metric mapped to A and M', () => {
    expect(unitMapProblems(definition, unitMap)).toEqual([]);
  });

  it('rejects a second attribute, a second metric, extra Report Objects and a wrong map', () => {
    expect(unitMapProblems({ ...definition, rows: ['Category', 'Region'], reportObjects: ['Category', 'Region', 'Revenue'] }, unitMap))
      .toContain('F8 must have exactly one attribute in the grid');
    expect(unitMapProblems({ ...definition, metrics: ['Revenue', 'Cost'], reportObjects: ['Category', 'Revenue', 'Cost'] }, unitMap))
      .toContain('F8 must have exactly one metric');
    expect(unitMapProblems({ ...definition, reportObjects: ['Category', 'Revenue', 'Year'] }, unitMap))
      .toContain('F8 reportObjects must be exactly the attribute and the metric');
    expect(unitMapProblems(definition, { Category: 'M', Revenue: 'M' })).toContain('F8 unitMap must map Category to A and Revenue to M');
    expect(unitMapProblems(definition, undefined)).toContain('F8 unitMap must map Category to A and Revenue to M');
  });
});
