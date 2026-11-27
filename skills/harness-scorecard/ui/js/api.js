// The only module that talks to the server. Throws an Error with the server's message on failure.
import { uniqueIds } from './render/fnPipelineConfig.js';
const FILTER_KEYS = ['from', 'to', 'project', 'view', 'job', 'model', 'feature', 'platformVersion'];

const query = (filter, extra = {}) => {
  const params = new URLSearchParams();
  FILTER_KEYS.forEach((k) => filter[k] && params.set(k, filter[k]));
  Object.entries(extra).forEach(([k, v]) => v && params.set(k, v));
  const text = params.toString();
  return text ? `?${text}` : '';
};

const getJson = async (path) => {
  const res = await fetch(path, { headers: { accept: 'application/json' } });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ? `${body.error}${body.errors ? `: ${body.errors.join(', ')}` : ''}` : `HTTP ${res.status}`);
  return body;
};

export const loadAll = async (filter, breakdownChoice) => {
  const [results, tcs, coverage, breakdown, queue] = await Promise.all([
    getJson(`/api/results${query(filter)}`),
    getJson(`/api/tcs${query(filter)}`),
    getJson('/api/coverage'),
    getJson(`/api/breakdown${query(filter, breakdownChoice)}`),
    getJson('/api/queue'),
  ]);
  return { results, tcs, coverage, breakdown, queue };
};

export const loadBreakdown = (filter, breakdownChoice) => getJson(`/api/breakdown${query(filter, breakdownChoice)}`);

// The units behind one rate under the page's filters (SPEC-data-accuracy §4.5).
// A Feature delivery tile's units are its release's (filter.release; none = the newest tracked one).
export const fetchRows = (metricId, filter) => getJson(`/api/rows${query(filter, { metric: metricId, release: filter.release })}`);

// "By model" for one skill: its success metric and the two per-success ratios, each split by model.
export const loadByModel = async (filter, ids) => {
  const split = (metric) => loadBreakdown(filter, { metric, dim: 'model' }).then((b) => b.groups);
  const [success, cost, tokens] = await Promise.all([split(ids.success), split(ids.cost), split(ids.tokens)]);
  return { success, cost, tokens };
};

// Function tabs (SPEC-by-function): every number is computed by the server.
export const loadFunctions = (filter) => getJson(`/api/functions${query(filter)}`);

const TC_FAIL_LIMIT = 500;

// "All pipelines" values (/api/results) and one breakdown by pipeline per metric (SPEC D6).
// → { results, groups: { [metricId]: [{ key, result }] }, pipelines } for fnPipelineColumns.js.
export const loadPipelineColumns = async (filter, ids) => {
  const [all, filters, ...splits] = await Promise.all([
    getJson(`/api/results${query(filter)}`), getJson('/api/filters'),
    ...ids.map((metric) => loadBreakdown(filter, { metric, dim: 'pipeline' }).catch(() => ({ groups: [] }))),
  ]);
  const wanted = new Set(ids);
  return { results: (all.results ?? []).filter((r) => wanted.has(r.metricId)), groups: Object.fromEntries(ids.map((id, i) => [id, splits[i].groups])), pipelines: filters.knownPipelines ?? [] };
};

const EXTRAS = {
  'automation-review': async (filter) => {
    const [pipelines, untagged, aiDefects, tcFail, columns] = await Promise.all([
      ...['pipelines', 'untagged', 'ai-defects'].map((route) => getJson(`/api/${route}${query(filter)}`)),
      getJson(`/api/tc-fail-frequency${query(filter, { limit: TC_FAIL_LIMIT })}`),
      loadPipelineColumns(filter, uniqueIds),
    ]);
    return { pipelines, untagged, aiDefects, tcFail, columns };
  },
  'defect-verify': async (filter) => ({ verified: await getJson(`/api/verified${query(filter)}`) }),
  'new-feature-test': async (filter) => {
    const [features, aiDefects] = await Promise.all(['features', 'ai-defects'].map((route) => getJson(`/api/${route}${query(filter)}`)));
    return { features, aiDefects };
  },
  // One release, never the time span (SPEC-feature-delivery §6). A release no longer tracked (a stale
  // URL) falls back to the default one, so the picker stays usable.
  'feature-delivery': async (filter) => {
    const path = (release) => `/api/delivery${query({}, { release, project: filter.project })}`;
    const delivery = getJson(path(filter.release)).catch((e) => (filter.release && e.message === 'UNTRACKED_RELEASE' ? getJson(path()) : Promise.reject(e)));
    // The Releases panel offers its buttons only to a viewer who may write; unknown = read-only.
    const access = fetchAccess().catch(() => ({ readOnly: true }));
    return { delivery: await delivery, access: await access };
  },
};
export const loadFunctionExtras = (tab, filter) => (EXTRAS[tab] ? EXTRAS[tab](filter) : Promise.resolve({}));

// { readOnly, public }: whether this viewer may refresh and answer (LAN viewers of --public may not).
export const fetchAccess = () => getJson('/api/access');

export const refresh = async () => {
  const res = await fetch('/api/refresh', { method: 'POST', headers: { 'x-scorecard': '1' } });
  return { status: res.status, body: await res.json() };
};

// A write from the page: the custom header the server's guard asks for, and a JSON body.
const postJson = async (path, payload) => {
  const res = await fetch(path, { method: 'POST', headers: { 'x-scorecard': '1', 'content-type': 'application/json' }, body: JSON.stringify(payload) });
  return { status: res.status, body: await res.json() };
};

// A "Needs your input" answer; the server derives the corrections from the live queue.
const postAnswer = (payload) => postJson('/api/corrections', payload);
export const answer = (itemId, answerId, reason) => postAnswer({ itemId, answer: answerId, reason });
// One answer for every question in a day group (all or nothing on the server).
export const answerAll = (itemIds, answerId, reason) => postAnswer({ itemIds, answer: answerId, reason });
// The owner's note on a unit (SPEC-unit-details §2.1), through the same loopback-only route.
export const postNote = (rowId, text, detail) => postAnswer({ note: { rowId, text, ...(detail ? { detail } : {}) } });

// The Feature delivery Releases panel (SPEC-feature-delivery §3.1): add or remove a tracked release, or
// re-read one now. Both wait for the server's collect.
export const changeDeliveryRelease = (action, release) => postJson('/api/delivery/releases', { action, release });
export const syncDeliveryRelease = (release) => postJson('/api/delivery/sync', { release });
// "Check a sample" (SPEC-feature-delivery §5.3): the server draws and stores it.
export const drawDeliverySample = (release) => postJson('/api/delivery/sample', { release });

// Evidence (SPEC-data-accuracy §4.7): one defect's or run finding's bundle, and one file's text.
export const fetchEvidenceBundle = (id) => getJson(`/api/evidence-bundle?id=${encodeURIComponent(id)}`);

// → { status, text }: never throws, so the viewer can say "Not allowed", "Not found" or "Too large".
export const fetchEvidenceText = async (path) => {
  try {
    const res = await fetch(`/api/evidence-file?path=${encodeURIComponent(path)}`, { headers: { accept: 'text/plain' } });
    return { status: res.status, text: res.ok ? await res.text() : '' };
  } catch {
    return { status: 0, text: '' };
  }
};
