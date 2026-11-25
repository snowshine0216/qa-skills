// formal-fixture-catalog/v1: the Bombadil backtest fixtures F1..F8 (integration-plan T3.1).
import { describe, expect, it } from 'vitest';
import { FIXTURE_CATALOG, validateCatalog } from '../../lib/formal/fixtureCatalog.mjs';

const LANE = 'Profiles/{lane} ({lane})/My Reports';
const PROJECT = 'MicroStrategy Tutorial';
const SOURCE = {
  kind: 'inventory', name: 'RPT_BCIN6386_NoDeps', folder_path: 'Shared Reports/BCIN-6386', object_type: 'report',
  object_id: 'DFA6E008E642F33F8DFDBF87B15E0243',
};
const record = name => ({
  name, object_type: 'report', object_id: null, folder_path: LANE, owner: '{lane}', project: PROJECT,
  capabilities: ['formal-fixture'], open_url: null, source: 'created', created_by_run: 'formal-integration-T3.5',
  feature_tags: ['BCIN-6386', 'formal-backtest'],
});
const fixture = n => {
  const id = `F${n}`;
  const copyName = `RPT_FORMAL_${id}_slug_${n}`;
  return {
    id, slug: `slug_${n}`, copyName, bugClass: 'a class', purpose: 'why',
    targets: n === 1 ? [{ key: 'BCIN-10869', resolution: 'Will Not Fix', trigger: 'x on a metric a derived metric uses' }] : [],
    source: SOURCE, build: ['Save As into My Reports'],
    definition: { pageBy: [], rows: ['Region'], columns: ['Metric Names'], metrics: ['Revenue'], reportObjects: ['Region', 'Revenue'] },
    bombadil: { app: 'report', dataRetrieval: 'resumed', actions: ['chipX'], properties: ['INV_GONE_STAYS_GONE'] },
    unitMap: n === 8 ? { Region: 'A', Revenue: 'M', 'Metric Names': 'M' } : undefined,
    record: record(copyName),
  };
};
const catalog = (overrides = {}) => ({
  schema: FIXTURE_CATALOG,
  env: { id: 'tec-l-1183620', project: PROJECT, projectId: 'B7CA92F04B9FAE8D941C3E9B7E0CD754' },
  laneFolder: LANE,
  requiredDefects: ['BCIN-10869'],
  fixtures: [1, 2, 3, 4, 5, 6, 7, 8].map(fixture),
  openItems: [],
  ...overrides,
});
const withFixture = (n, change) => catalog({ fixtures: catalog().fixtures.map(f => (f.id === `F${n}` ? change(f) : f)) });

describe('validateCatalog', () => {
  it('accepts a complete catalog', () => {
    expect(validateCatalog(catalog())).toEqual([]);
  });

  it('rejects a wrong schema and a missing fixture list', () => {
    expect(validateCatalog(catalog({ schema: 'v0' }))).toContain(`schema must be ${FIXTURE_CATALOG}`);
    expect(validateCatalog(catalog({ fixtures: null }))).toContain('fixtures must be a list');
  });

  it('requires the ids F1..F8 exactly once', () => {
    const [first, ...rest] = catalog().fixtures;
    expect(validateCatalog(catalog({ fixtures: rest }))).toContain('fixture ids must be F1..F8, each once');
    expect(validateCatalog(catalog({ fixtures: [first, first, ...rest.slice(1)] }))).toContain('fixture ids must be F1..F8, each once');
  });

  it('rejects a malformed target defect key and a target with no trigger', () => {
    const bad = withFixture(1, f => ({ ...f, targets: [{ key: 'BCIN10869', resolution: 'Will Not Fix', trigger: '' }] }));
    expect(validateCatalog(bad)).toEqual(expect.arrayContaining([
      'F1: target key BCIN10869 must look like BCIN-<n>', 'F1: target BCIN10869 needs a trigger',
    ]));
  });

  it('reports a required defect no fixture targets', () => {
    expect(validateCatalog(catalog({ requiredDefects: ['BCIN-10869', 'BCIN-10935'] })))
      .toContain('required defect BCIN-10935 is not targeted by any fixture');
  });

  it('requires a source, build steps and a record on every fixture', () => {
    const bad = withFixture(3, f => ({ ...f, source: undefined, build: [], record: undefined }));
    expect(validateCatalog(bad)).toEqual(expect.arrayContaining([
      'F3: source must be an inventory or builtin source', 'F3: build must list steps', 'F3: record must be an object',
    ]));
  });

  it('requires copy names that match RPT_FORMAL_<Fn>_<slug> and are unique', () => {
    const renamed = withFixture(2, f => ({ ...f, copyName: 'RPT_F2_x', record: record('RPT_F2_x') }));
    expect(validateCatalog(renamed)).toContain('F2: copyName must be RPT_FORMAL_F2_slug_2');
    const dup = withFixture(2, f => ({ ...f, slug: 'slug_1', copyName: 'RPT_FORMAL_F1_slug_1', record: record('RPT_FORMAL_F1_slug_1') }));
    expect(validateCatalog(dup)).toContain('copy names must be unique');
  });

  it('rejects an unknown Bombadil action or property', () => {
    const bad = withFixture(4, f => ({ ...f, bombadil: { ...f.bombadil, actions: ['saveAs'], properties: ['INV_NOPE'] } }));
    expect(validateCatalog(bad)).toEqual(expect.arrayContaining([
      'F4: bombadil.actions has unknown saveAs', 'F4: bombadil.properties has unknown INV_NOPE',
    ]));
  });
});
