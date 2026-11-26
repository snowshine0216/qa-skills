// formal-fixture-catalog/v1: the report fixtures F1..F8 the Bombadil known-bug backtest runs on (integration-plan
// T3.1). Pure. validateCatalog returns one problem message per failed check, [] when the catalog is usable: ids F1..F8
// each once, well-formed target defect keys with a trigger, every required defect targeted, unique copy names
// RPT_FORMAL_<Fn>_<slug>, a source, build steps, a definition, Bombadil actions and properties from the T3.2/T3.3
// vocabulary, a record the inventory accepts, and for F8 exactly one attribute and one metric (model units A, M).
import { definitionProblems, recordProblems, sourceProblems, unitMapProblems } from './fixtureParts.mjs';
import { FIXTURE_CATALOG, problemsOf } from './schemas.mjs';

export { FIXTURE_CATALOG };

export const FIXTURE_IDS = Object.freeze(['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8']);
// T3.2 reachable controls, plus the two network seams the backtest drives (failure injection, slow template update).
export const ACTIONS = Object.freeze([
  'chipX', 'removeAll', 'dragOut', 'pauseResume', 'undoRedo', 'addBack', 'closeDontSave', 'rapidBurst',
  'failTemplateUpdate', 'slowTemplateUpdate', 'createBlankReport',
]);
// T3.3 model rules and product oracles.
export const PROPERTIES = Object.freeze([
  'INV_RFR_RESETS_UNDO', 'INV_ASK', 'INV_GONE_STAYS_GONE', 'INV_GRID_IN_REPORT',
  'STALE_GRID', 'PANELS_VANISH', 'SPINNER_NEVER_CLEARS', 'SERVER_ERROR_DIALOG', 'CLICK_DROPPED',
]);
const RESOLUTIONS = Object.freeze(['Will Not Fix', 'Fixed']);
const KEY = /^BCIN-\d+$/;
const SLUG = /^[a-z0-9]+(_[a-z0-9]+)*$/;
const APPS = Object.freeze(['report', 'grid']);
const RETRIEVAL = Object.freeze(['paused', 'resumed']);

const text = value => typeof value === 'string' && value.trim() !== '';
const prefix = (id, problems) => problems.map(problem => `${id}: ${problem}`);

function targetProblems(targets) {
  if (!Array.isArray(targets)) return ['targets must be a list'];
  return targets.flatMap(target => problemsOf([
    [KEY.test(target?.key ?? ''), `target key ${target?.key} must look like BCIN-<n>`],
    [text(target?.trigger), `target ${target?.key} needs a trigger`],
    [RESOLUTIONS.includes(target?.resolution), `target ${target?.key} resolution must be ${RESOLUTIONS.join(' or ')}`],
  ]));
}

function vocabularyProblems(field, list, known) {
  if (!Array.isArray(list) || list.length === 0) return [`bombadil.${field} must list at least one`];
  return list.filter(item => !known.includes(item)).map(item => `bombadil.${field} has unknown ${item}`);
}

function bombadilProblems(bombadil) {
  return [
    ...problemsOf([
      [APPS.includes(bombadil?.app), 'bombadil.app must be report or grid'],
      [RETRIEVAL.includes(bombadil?.dataRetrieval), 'bombadil.dataRetrieval must be paused or resumed'],
    ]),
    ...vocabularyProblems('actions', bombadil?.actions, ACTIONS),
    ...vocabularyProblems('properties', bombadil?.properties, PROPERTIES),
  ];
}

function fixtureProblems(fixture, catalog) {
  const expectedName = `RPT_FORMAL_${fixture.id}_${fixture.slug}`;
  const definition = definitionProblems(fixture.definition);
  return prefix(fixture.id, [
    ...problemsOf([
      [SLUG.test(fixture.slug ?? ''), 'slug must be lower-case words joined by _'],
      [fixture.copyName === expectedName, `copyName must be ${expectedName}`],
      [text(fixture.bugClass) && text(fixture.purpose), 'bugClass and purpose must be text'],
      [Array.isArray(fixture.build) && fixture.build.length > 0 && fixture.build.every(text), 'build must list steps'],
    ]),
    ...targetProblems(fixture.targets),
    ...sourceProblems(fixture.source),
    ...(fixture.extraSources ?? []).flatMap(source => sourceProblems(source).map(p => `extra ${p}`)),
    ...definition,
    ...(fixture.id === 'F8' && definition.length === 0 ? unitMapProblems(fixture.definition, fixture.unitMap) : []),
    ...bombadilProblems(fixture.bombadil),
    ...recordProblems(fixture.record, { laneFolder: catalog.laneFolder, project: catalog.env?.project, copyName: fixture.copyName }),
  ]);
}

function catalogWideProblems(catalog, fixtures) {
  const ids = fixtures.map(fixture => fixture?.id);
  const copyNames = fixtures.map(fixture => fixture?.copyName);
  const targeted = new Set(fixtures.flatMap(fixture => (fixture?.targets ?? []).map(target => target?.key)));
  return [
    ...problemsOf([
      [ids.length === FIXTURE_IDS.length && FIXTURE_IDS.every(id => ids.includes(id)), 'fixture ids must be F1..F8, each once'],
      [new Set(copyNames).size === copyNames.length, 'copy names must be unique'],
      [text(catalog.laneFolder), 'laneFolder must be text'],
      [text(catalog.env?.id) && text(catalog.env?.project), 'env needs an id and a project'],
    ]),
    ...(catalog.requiredDefects ?? []).filter(key => !targeted.has(key))
      .map(key => `required defect ${key} is not targeted by any fixture`),
  ];
}

export function validateCatalog(catalog) {
  const head = problemsOf([
    [catalog?.schema === FIXTURE_CATALOG, `schema must be ${FIXTURE_CATALOG}`],
    [Array.isArray(catalog?.fixtures), 'fixtures must be a list'],
  ]);
  if (!Array.isArray(catalog?.fixtures)) return head;
  const fixtures = catalog.fixtures;
  return [
    ...head,
    ...catalogWideProblems(catalog, fixtures),
    ...fixtures.filter(fixture => fixture && typeof fixture === 'object').flatMap(fixture => fixtureProblems(fixture, catalog)),
  ];
}
