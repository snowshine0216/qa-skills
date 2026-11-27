// The exploration budget for one invocation: which object each run starts from, and the replay limits. Pure.
import { accountVars, envIdOf } from './inputs.mjs';

const HEX_32 = /^[0-9A-Fa-f]{32}$/;
const DEFAULTS = { runs: 2, minutes: 10, replayClasses: 2, liveCapMinutes: 90, save: true, ownerRaised: false };
const LIMITS = { runs: [1, 2], minutes: [1, 10], replayClasses: [0, 2], liveCapMinutes: [1, 90] };

function limitProblem(name, value, ownerRaised) {
  const [min, max] = LIMITS[name];
  if (!Number.isInteger(value) || value < min) return `${name} must be a whole number of at least ${min}`;
  if (value > max && !ownerRaised) return `${name} ${value} is above ${max} (raising needs the owner)`;
  return null;
}

function budgetProblems(options) {
  return Object.keys(LIMITS).map(name => limitProblem(name, options[name], options.ownerRaised)).filter(Boolean);
}

function startObjects(objects) {
  const valid = objects.filter(object => HEX_32.test(object.id ?? ''));
  const unique = valid.reduce((kept, object) => (
    kept.some(seen => seen.id === object.id.toUpperCase()) ? kept : [...kept, { ...object, id: object.id.toUpperCase() }]
  ), []);
  const problems = objects.filter(object => !valid.includes(object)).map(object => `object id is not 32-hex: ${object.id}`);
  return { unique, problems };
}

function assignRuns(objects, { runs, minutes }) {
  if (!objects.length || !Number.isInteger(runs) || runs < 1) return [];
  return Array.from({ length: runs }, (_, index) => {
    const object = objects[index % objects.length];
    return { n: index + 1, objectId: object.id, objectName: object.name ?? null, minutes };
  });
}

export function runPlan(inputs, opts = {}) {
  const options = { ...DEFAULTS, ...opts };
  const envId = inputs.envId ?? envIdOf(inputs.envUrl);
  const { unique, problems: objectProblems } = startObjects(inputs.objects ?? []);
  const problems = [
    ...(inputs.problems ?? []),
    ...(envId ? [] : ['no environment']),
    ...objectProblems,
    ...(unique.length ? [] : ['no objects']),
    ...budgetProblems(options),
  ];
  return {
    envId: envId ?? null,
    vars: envId ? accountVars(envId) : null,
    projectId: inputs.projectId ?? null,
    save: options.save,
    runs: assignRuns(unique, options),
    replay: { maxClasses: options.replayClasses, liveCapMinutes: options.liveCapMinutes },
    problems: [...new Set(problems)],
  };
}
