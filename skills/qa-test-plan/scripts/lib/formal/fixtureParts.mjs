// Checks for the parts of one formal-fixture-catalog/v1 fixture: its source, the inventory record the coordinator
// writes after building the copy, the grid definition, and (F8) the map onto the model units A and M. Pure.
// The record is also run through the inventory's own write-boundary check (mergeObjects on an empty store), so a
// record this accepts is one `strategy-object-inventory record` accepts.
import { mergeObjects } from '../../../../strategy-object-inventory/scripts/lib/inventoryMerge.mjs';
import { problemsOf } from './schemas.mjs';

const OBJECT_ID = /^[0-9A-F]{32}$/;
const SOURCE_TYPES = Object.freeze(['report', 'template']);
const REQUIRED_TAGS = Object.freeze(['BCIN-6386', 'formal-backtest']);
const GRID_ZONES = Object.freeze(['pageBy', 'rows', 'columns']);
const METRIC_NAMES = 'Metric Names';

const text = value => typeof value === 'string' && value.trim() !== '';
const texts = value => Array.isArray(value) && value.length > 0 && value.every(text);
const names = value => Array.isArray(value) && value.every(text);

export function sourceProblems(source) {
  if (source?.kind === 'builtin') {
    return problemsOf([
      [text(source.name) && text(source.path), 'builtin source needs a name and a path'],
      [source.object_id === undefined, 'builtin source must not carry an object_id'],
    ]);
  }
  if (source?.kind !== 'inventory') return ['source must be an inventory or builtin source'];
  return problemsOf([
    [text(source.name) && text(source.folder_path), 'source needs a name and a folder_path'],
    [OBJECT_ID.test(source.object_id ?? ''), 'source object_id must be 32 upper-case hex characters'],
    [SOURCE_TYPES.includes(source.object_type), 'source object_type must be report or template'],
  ]);
}

function inventoryRefusal(record) {
  try {
    mergeObjects({ objects: [] }, [record], { scannedAt: '1970-01-01T00:00:00.000Z' });
    return null;
  } catch (error) {
    return `inventory refuses the record: ${error.message}`;
  }
}

export function recordProblems(record, { laneFolder, project, copyName }) {
  if (record === null || typeof record !== 'object' || Array.isArray(record)) return ['record must be an object'];
  const refusal = inventoryRefusal(record);
  return [
    ...(refusal ? [refusal] : []),
    ...problemsOf([
      [record.name === copyName, 'record.name must equal the copy name'],
      [record.object_type === 'report', 'record.object_type must be report'],
      [record.folder_path === laneFolder, 'record.folder_path must be the lane folder'],
      [record.project === project, 'record.project must be the catalog project'],
      [record.source === 'created', 'record.source must be created'],
      [record.object_id === null, 'record.object_id must be null until the copy is built'],
      [texts(record.capabilities), 'record.capabilities must list strings'],
      [names(record.feature_tags) && REQUIRED_TAGS.every(tag => record.feature_tags.includes(tag)),
        `record.feature_tags must include ${REQUIRED_TAGS.join(' and ')}`],
      [text(record.created_by_run), 'record.created_by_run must name the build run'],
    ]),
  ];
}

const gridObjects = definition => GRID_ZONES.flatMap(zone => definition[zone]).filter(name => name !== METRIC_NAMES);
const attributesOf = definition => gridObjects(definition).filter(name => !definition.metrics.includes(name));

export function definitionProblems(definition) {
  const shaped = definition && [...GRID_ZONES, 'metrics', 'reportObjects'].every(key => names(definition[key]));
  if (!shaped) return ['definition needs pageBy, rows, columns, metrics and reportObjects lists'];
  const inGrid = [...new Set([...gridObjects(definition), ...definition.metrics])];
  return inGrid.filter(name => !definition.reportObjects.includes(name))
    .map(name => `definition: ${name} is in the grid but not in reportObjects`);
}

export function unitMapProblems(definition, unitMap) {
  const attributes = attributesOf(definition);
  const [attribute] = attributes;
  const [metric] = definition.metrics;
  const objects = [...definition.reportObjects].sort().join('\u0000');
  const mapped = unitMap?.[attribute] === 'A' && unitMap?.[metric] === 'M'
    && Object.entries(unitMap).every(([name, unit]) => name === attribute || (unit === 'M' && [metric, METRIC_NAMES].includes(name)));
  return problemsOf([
    [attributes.length === 1, 'F8 must have exactly one attribute in the grid'],
    [definition.metrics.length === 1, 'F8 must have exactly one metric'],
    [objects === [attribute, metric].sort().join('\u0000'), 'F8 reportObjects must be exactly the attribute and the metric'],
    [Boolean(mapped), `F8 unitMap must map ${attribute} to A and ${metric} to M`],
  ]);
}
