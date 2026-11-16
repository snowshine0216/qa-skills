// The only module that talks to the server. Throws an Error with the server's message on failure.
const FILTER_KEYS = ['from', 'to', 'project', 'view', 'job', 'model'];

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

// "By model" for one skill: its success metric and the two per-success ratios, each split by model.
export const loadByModel = async (filter, ids) => {
  const split = (metric) => loadBreakdown(filter, { metric, dim: 'model' }).then((b) => b.groups);
  const [success, cost, tokens] = await Promise.all([split(ids.success), split(ids.cost), split(ids.tokens)]);
  return { success, cost, tokens };
};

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
