// `bombadil trace <run.bin> --json` states to formal-observed/v1 lines, for the report editor. Pure.
// A state with a "modelObs" snapshot (observe-dom.js run in a Bombadil extract) uses it: screen, retrieval and undo
// as they are when they fit the contract, grid and ro (real object names) mapped to model units. Otherwise it falls
// back to what the R6 run recorded: screen "author" from an /edit URL, and the grid from the featureTargets
// snapshot's chip "x" names. That snapshot lists only chips whose "x" is in the viewport, so an empty list says
// nothing (hidden chips and an empty grid look the same) and the grid is left out.
// config (model/observe.json): { units: { "<real object name>": "<model unit>" }, startClosed }. Names the map
// does not list are ignored: the model has one attribute "A" and one metric "M", so only the objects that stand
// for them count. startClosed: the run began by opening the editor URL from outside, so the model start
// (screen "closed") comes first.
const SCREENS = new Set(['closed', 'consume', 'author', 'ask']);
const RETRIEVALS = new Set(['live', 'paused']);
const isStringList = value => Array.isArray(value) && value.every(item => typeof item === 'string');
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

const toUnits = (names, units) => [...new Set(names.filter(name => Object.hasOwn(units, name)).map(name => units[name]))].sort();
const snapshot = (state, name) => (state.metadata?.snapshots ?? []).find(item => item?.name === name)?.value;

export function actionLabel(action) {
  if (action === null || action === undefined) return null;
  if (typeof action === 'string') return action;
  const [kind] = Object.keys(action);
  const fingerprint = action[kind]?.fingerprint ?? {};
  const name = fingerprint.accessible_name ?? fingerprint.accessibleName ?? fingerprint.tag;
  return name ? `${kind}: ${name}` : kind;
}

function fromModelObs(value, units) {
  return {
    ...(SCREENS.has(value.screen) ? { screen: value.screen } : {}),
    ...(RETRIEVALS.has(value.retrieval) ? { retrieval: value.retrieval } : {}),
    ...(isStringList(value.grid) ? { grid: toUnits(value.grid, units) } : {}),
    ...(isStringList(value.ro) ? { ro: toUnits(value.ro, units) } : {}),
    ...(typeof value.undo === 'boolean' ? { undo: value.undo } : {}),
  };
}

const pathOf = url => { try { return new URL(url).pathname; } catch { return ''; } };

function fromR6(state, units) {
  const chips = (snapshot(state, 'featureTargets') ?? []).filter(target => target?.kind === 'x').map(target => String(target.name));
  return {
    ...(pathOf(state.metadata?.state?.url).endsWith('/edit') ? { screen: 'author' } : {}),
    ...(chips.length > 0 ? { grid: toUnits(chips, units) } : {}),
  };
}

function observedOf(state, units) {
  const modelObs = snapshot(state, 'modelObs');
  const obs = isObject(modelObs) ? fromModelObs(modelObs, units) : fromR6(state, units);
  const timestamp = state.metadata?.timestamp;
  return { t: Number.isFinite(timestamp) ? Math.round(timestamp / 1000) : null, action: actionLabel(state.metadata?.action), obs };
}

export function bombadilObserved(states, config) {
  const lines = states.map(state => observedOf(state, config.units));
  const start = config.startClosed && lines.length > 0
    ? [{ t: lines[0].t, action: 'start: the run opens the editor URL', obs: { screen: 'closed' } }] : [];
  return [...start, ...lines].map((line, i) => ({ i, ...line }));
}

export function observeConfigProblems(config) {
  if (!isObject(config?.units)) return ['units must be an object of real object name -> model unit'];
  return [
    ...Object.entries(config.units).filter(([, unit]) => typeof unit !== 'string').map(([name]) => `units.${name} must be a string`),
    ...(config.startClosed === undefined || typeof config.startClosed === 'boolean' ? [] : ['startClosed must be a boolean']),
  ];
}
