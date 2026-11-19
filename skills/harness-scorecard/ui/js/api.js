// The only module that talks to the server. Throws an Error with the server's message on failure.
const FILTER_KEYS = ['from', 'to', 'project', 'view', 'job', 'model', 'feature'];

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
export const fetchRows = (metricId, filter) => getJson(`/api/rows${query(filter, { metric: metricId })}`);

// "By model" for one skill: its success metric and the two per-success ratios, each split by model.
export const loadByModel = async (filter, ids) => {
  const split = (metric) => loadBreakdown(filter, { metric, dim: 'model' }).then((b) => b.groups);
  const [success, cost, tokens] = await Promise.all([split(ids.success), split(ids.cost), split(ids.tokens)]);
  return { success, cost, tokens };
};

// Function tabs (SPEC-by-function): every number is computed by the server.
export const loadFunctions = (filter) => getJson(`/api/functions${query(filter)}`);

// The automation-review Schedule panel (T23b): its rows and whether this viewer may change them.
// A failure becomes { error } so the rest of the tab still loads.
export const loadSchedule = async () => {
  try {
    const [rows, access] = await Promise.all([getJson('/api/schedule'), getJson('/api/access')]);
    return { rows, readOnly: access.readOnly };
  } catch (e) {
    return { error: e.message };
  }
};

// A schedule change { profile, enabled, days, at } → { status, body } (body.status: the new row).
export const saveSchedule = async (payload) => {
  const res = await fetch('/api/schedule', { method: 'POST', headers: { 'x-scorecard': '1', 'content-type': 'application/json' }, body: JSON.stringify(payload) });
  return { status: res.status, body: await res.json() };
};

const EXTRAS = {
  'automation-review': async (filter) => {
    const lists = Promise.all(['pipelines', 'untagged', 'ai-defects'].map((route) => getJson(`/api/${route}${query(filter)}`)));
    const [[pipelines, untagged, aiDefects], schedule] = await Promise.all([lists, loadSchedule()]);
    return { pipelines, untagged, aiDefects, schedule };
  },
  'rtt-verify': async (filter) => ({ verified: await getJson(`/api/verified${query(filter)}`) }),
  'new-feature-test': async (filter) => {
    const [features, aiDefects] = await Promise.all(['features', 'ai-defects'].map((route) => getJson(`/api/${route}${query(filter)}`)));
    return { features, aiDefects };
  },
};
export const loadFunctionExtras = (tab, filter) => (EXTRAS[tab] ? EXTRAS[tab](filter) : Promise.resolve({}));

// { readOnly, public }: whether this viewer may refresh and answer (LAN viewers of --public may not).
export const fetchAccess = () => getJson('/api/access');

export const refresh = async () => {
  const res = await fetch('/api/refresh', { method: 'POST', headers: { 'x-scorecard': '1' } });
  return { status: res.status, body: await res.json() };
};

// A "Needs your input" answer; the server derives the corrections from the live queue.
const postAnswer = async (payload) => {
  const res = await fetch('/api/corrections', { method: 'POST', headers: { 'x-scorecard': '1', 'content-type': 'application/json' }, body: JSON.stringify(payload) });
  return { status: res.status, body: await res.json() };
};
export const answer = (itemId, answerId, reason) => postAnswer({ itemId, answer: answerId, reason });
// One answer for every question in a day group (all or nothing on the server).
export const answerAll = (itemIds, answerId, reason) => postAnswer({ itemIds, answer: answerId, reason });
// The owner's note on a unit (SPEC-unit-details §2.1), through the same loopback-only route.
export const postNote = (rowId, text, detail) => postAnswer({ note: { rowId, text, ...(detail ? { detail } : {}) } });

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
