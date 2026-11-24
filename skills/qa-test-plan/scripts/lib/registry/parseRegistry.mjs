// Pure: parse references/models/registry.json and validate its shape. Returns { registry, problems }; the
// registry is null only when the text is not JSON.

export const SURFACE_STATUSES = Object.freeze(['active', 'candidate']);
const STRING_FIELDS = ['id', 'module', 'dir', 'view', 'contract', 'probes', 'backlog'];

const isText = value => typeof value === 'string' && value.trim() !== '';

const buildOk = build => Boolean(build) && typeof build === 'object'
  && isText(build.env) && isText(build.probedOn) && (build.build === null || isText(build.build));

function contractProblems(contracts) {
  return Object.entries(contracts).flatMap(([id, contract]) => {
    const hooks = contract?.hooks;
    const ok = Array.isArray(hooks) && hooks.length > 0 && hooks.every(isText);
    return ok ? [] : [`contract "${id}": "hooks" must be a non-empty array of strings`];
  });
}

function surfaceProblems(surface, contracts) {
  const label = isText(surface?.id) ? surface.id : JSON.stringify(surface);
  const fields = STRING_FIELDS.filter(field => !isText(surface?.[field]))
    .map(field => `${label}: "${field}" must be a non-empty string`);
  const status = SURFACE_STATUSES.includes(surface?.status) ? [] : [`${label}: status "${surface?.status}" is not active or candidate`];
  const contract = !isText(surface?.contract) || Object.hasOwn(contracts, surface.contract)
    ? [] : [`${label}: contract "${surface.contract}" is not in "contracts"`];
  const build = buildOk(surface?.build) ? [] : [`${label}: "build" must be { env, probedOn, build } with build a string or null`];
  return [...fields, ...status, ...contract, ...build];
}

function duplicates(values, what) {
  const seen = values.filter((value, index) => values.indexOf(value) !== index);
  return [...new Set(seen)].map(value => `duplicate ${what} "${value}"`);
}

export function parseRegistry(text) {
  let doc;
  try {
    doc = JSON.parse(text);
  } catch (error) {
    return { registry: null, problems: [`registry.json does not parse: ${error.message}`] };
  }
  if (!Array.isArray(doc?.surfaces) || doc.surfaces.length === 0) {
    return { registry: doc, problems: ['registry.json: "surfaces" must be a non-empty array'] };
  }
  const contracts = doc.contracts && typeof doc.contracts === 'object' ? doc.contracts : {};
  const problems = [
    ...contractProblems(contracts),
    ...doc.surfaces.flatMap(surface => surfaceProblems(surface, contracts)),
    ...duplicates(doc.surfaces.map(s => s?.id), 'surface id'),
    ...duplicates(doc.surfaces.map(s => s?.module), 'base module'),
  ];
  return { registry: { ...doc, contracts }, problems };
}
