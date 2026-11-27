// Round 2: the replay side of the network seams and the request log the round-2 oracles read. armSeam re-arms the
// run's seam (spec net.ts t33Seam) at the same step: a one-shot Playwright route on the session's own page that fails
// (HTTP 500 or a network failure) or holds (3-8 s, then continues) the page's next template update
// (PUT api/model/reports/<id>). Like the spec's seam it only fails or delays a request the page itself made; it never
// sends one. The rules (which request, the hold clamp) are the spec's own seamRules.ts, imported as TypeScript:
// this module needs a Node that strips types (22.18+ / 23.6+; the live tools run on Node 25).
import { editRequests, isTemplateUpdate, maskPath, seamOf } from '../../../../skills/qa-test-explore/profiles/report-editor/spec/seamRules.ts';

const INJECTED = JSON.stringify({ code: 'FORMAL_SEAM', message: 'Injected by the formal backtest replay seam (failTemplateUpdate)' });
const ROUTE = '**/api/model/reports/**';
const sleep = ms => new Promise(done => setTimeout(done, ms));

// Every API request of the page, with its start time and (later) status: { at, method, path, status }.
export function recordRequests(page) {
  const log = [];
  page.on('request', r => { if (/\/api\//.test(r.url())) log.push({ at: Date.now(), method: r.method(), path: maskPath(r.url()), status: null, req: r }); });
  page.on('requestfinished', async r => { const e = log.find(x => x.req === r); if (e) e.status = (await r.response().catch(() => null))?.status() ?? null; });
  page.on('requestfailed', r => { const e = log.find(x => x.req === r); if (e) e.status = 0; });
  return log;
}

export async function armSeam(page, { kind, mode, holdMs }, seamLog) {
  const seam = seamOf(kind, mode, holdMs, Date.now());
  if (!seam) return `seam refused: ${kind}/${mode}`;
  let taken = false;
  const handler = async route => {
    const req = route.request();
    if (taken || !isTemplateUpdate(req.method(), req.url())) return route.fallback();
    taken = true;
    seamLog.push({ type: 'hit', at: Date.now(), kind, mode: seam.mode, holdMs: seam.holdMs, path: maskPath(req.url()) });
    // No unroute here: inside the handler it hands the route on ("Route is already handled", live 2026-11-26).
    // `taken` keeps the seam one-shot; later requests fall back.
    if (seam.mode === 'network') return route.abort('failed');
    if (seam.mode === 'http500') return route.fulfill({ status: 500, contentType: 'application/json', body: INJECTED });
    await sleep(seam.holdMs);
    return route.continue();
  };
  await page.route(ROUTE, handler);
  seamLog.push({ type: 'armed', at: Date.now(), kind, mode: seam.mode, holdMs: seam.holdMs });
  return `armed ${kind}/${seam.mode}${seam.holdMs ? ` ${seam.holdMs} ms` : ''}`;
}

const DROP_MS = 10000;
// The spec's askRules.ts reading: only a 2xx template update is a change.
const isChange = r => r.status >= 200 && r.status < 300 && r.method === 'PUT' && /\/api\/model\/reports\/<id>$/.test(r.path);

// The INV_ASK observation: a title-bar Close pressed, the changes made before it (since the editor opened: unlike the
// spec, no settle, because the replay's first step comes right after the open, and a direct /edit open sends no
// template update), whether the save question came up, and whether the editor was left. samples: [{ t, url,
// saveQuestion }] after each step.
export function askObservation(rec, samples, requests, editorAt) {
  const close = rec.close[0] ?? null;
  const changes = close === null ? 0 : requests.filter(r => r.at >= editorAt && r.at <= close && isChange(r)).length;
  const after = close === null ? [] : samples.filter(s => s.t >= close);
  return { closePressed: close !== null, changes, saveQuestionSeen: after.some(s => s.saveQuestion), leftEditor: after.some(s => !/\/edit([?#]|$)/.test(s.url)) };
}

// The CLICK_DROPPED observation: per replayed "x" press, whether its request went out within DROP_MS (its own
// template update in report mode, any edit request otherwise) and whether the chip was still in the grid after.
export function dropObservation(rec, samples, requests) {
  const report = requests.some(r => r.method === 'PUT' && /\/api\/model\/reports\/<id>$/.test(r.path));
  const own = r => (report ? r.method === 'PUT' && /\/api\/model\/reports\/<id>$/.test(r.path) : true);
  return rec.xAt.map(({ name, at }) => {
    const sent = editRequests(requests, at).some(r => r.at <= at + DROP_MS && own(r));
    const later = samples.find(s => s.t >= at + DROP_MS) ?? samples[samples.length - 1];
    return { name, sent, stillThere: Boolean(later && later.chips.includes(name)) };
  });
}
