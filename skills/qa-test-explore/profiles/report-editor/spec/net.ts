// The network seams in the page (round 2, owner decision b): wrappers on the page's own fetch and XMLHttpRequest log
// every API request the page makes (seamRules.ts), and the custom action t33Seam arms a one-shot seam on the next
// template update (PUT api/model/reports/<id>). Acting only inside the lane's own page: a seam fails or delays a
// request the page itself made, and never sends one. The wrappers are installed once per page by netState, so the
// request log (read by ask.ts and dropped.ts) starts with the first state of each page.
// UNVERIFIED until a live run shows a "hit": whether the editor sends the template update through fetch or XHR (both
// are wrapped) and whether it keeps its own copy of fetch from before the wrap.
import { actions, extract, registerCustomAction } from "@antithesishq/bombadil/browser";
import { arm, emptyNet, onRequest, onResponse, seamOf, type Net, type ReqEntry, type Seam, type SeamEvent } from "./seamRules.ts";
import { safely } from "./page.ts";

type Holder = { n: Net };
type PageWindow = Window & typeof globalThis & { __t33Net?: Holder };
const INJECTED = JSON.stringify({ code: "FORMAL_SEAM", message: "Injected by the formal backtest seam (failTemplateUpdate)" });
const sleep = (w: Window, ms: number) => new Promise<void>((done) => w.setTimeout(done, ms));

// Logs the request; returns its id and the seam that applies to it (if any).
const take = (hold: Holder, method: string, url: string): [number, Seam | null] => {
  const [n, seam] = onRequest(hold.n, method, url, Date.now());
  hold.n = n;
  return [n.nextId - 1, seam];
};
const settle = (hold: Holder, id: number, status: number) => { hold.n = onResponse(hold.n, id, status); };

const urlOf = (input: RequestInfo | URL): string => (typeof input === "string" ? input : "url" in input ? input.url : input.href);
const methodOf = (input: RequestInfo | URL, init?: RequestInit): string =>
  (init && init.method) || (typeof input === "object" && "method" in input ? input.method : "GET");

const wrapFetch = (w: PageWindow, hold: Holder) => {
  const original = w.fetch.bind(w);
  w.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const [id, seam] = take(hold, methodOf(input, init), urlOf(input));
    try {
      if (seam && seam.mode === "network") throw new TypeError("Failed to fetch");
      if (seam && seam.mode === "http500") {
        settle(hold, id, 500);
        return new w.Response(INJECTED, { status: 500, statusText: "Internal Server Error", headers: { "Content-Type": "application/json" } });
      }
      if (seam && seam.mode === "hold") await sleep(w, seam.holdMs);
      const res = await original(input, init);
      settle(hold, id, res.status);
      return res;
    } catch (e) {
      settle(hold, id, 0);
      throw e;
    }
  };
};

// A failed XHR without a real send: the read-only fields are shadowed on the instance, then the events fire.
const fakeDone = (w: PageWindow, x: XMLHttpRequest, mode: "http500" | "network") => {
  const failed = mode === "network";
  const fields: { [k: string]: unknown } = failed
    ? { readyState: 4, status: 0, statusText: "", responseText: "", response: "" }
    : { readyState: 4, status: 500, statusText: "Internal Server Error", responseText: INJECTED, response: INJECTED };
  Object.entries(fields).forEach(([k, v]) => Object.defineProperty(x, k, { configurable: true, get: () => v }));
  const types = failed ? ["readystatechange", "error", "loadend"] : ["readystatechange", "load", "loadend"];
  w.setTimeout(() => types.forEach((t) => x.dispatchEvent(new w.ProgressEvent(t))), 50);
};

const wrapXhr = (w: PageWindow, hold: Holder) => {
  const proto = w.XMLHttpRequest.prototype;
  const open = proto.open as (...a: unknown[]) => void;
  const send = proto.send;
  const meta = new WeakMap<XMLHttpRequest, { method: string; url: string }>();
  proto.open = function (this: XMLHttpRequest, ...a: unknown[]) {
    meta.set(this, { method: String(a[0]), url: String(a[1]) });
    return open.apply(this, a);
  } as typeof proto.open;
  proto.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
    const m = meta.get(this) || { method: "GET", url: "" };
    const [id, seam] = take(hold, m.method, m.url);
    this.addEventListener("loadend", () => settle(hold, id, this.status));
    if (!seam) return send.call(this, body);
    if (seam.mode === "hold") { w.setTimeout(() => send.call(this, body), seam.holdMs); return; }
    fakeDone(w, this, seam.mode);
  };
};

// The page's request log and seam state, installed on first use in each page.
export const netOf = (win: Window): Net => {
  const w = win as PageWindow;
  if (w.__t33Net) return w.__t33Net.n;
  const hold: Holder = { n: emptyNet() };
  w.__t33Net = hold;
  wrapFetch(w, hold);
  wrapXhr(w, hold);
  return hold.n;
};

// t33Seam(kind, mode, holdMs): arm a seam (seamRules.ts seamOf; a bad kind or mode is a no-op). Never throws.
export const seamAction = registerCustomAction<[string, string, number]>("t33Seam", async (_document, window, kind, mode, holdMs) => {
  try {
    netOf(window);
    const hold = (window as PageWindow).__t33Net as Holder;
    const seam = seamOf(kind, mode, holdMs, Date.now());
    if (seam) hold.n = arm(hold.n, seam);
  } catch {
    return;
  }
});

// The snapshot in every state (the trace shows each arming and the request it hit): the armed seam, the last seam
// events, the number of requests so far and the last three.
export type NetReading = { armed: Seam | null; log: SeamEvent[]; requests: number; last: ReqEntry[] };
export const netState = extract((s) => safely<NetReading>({ armed: null, log: [], requests: 0, last: [] }, () => {
  const n = netOf(s.window);
  return { armed: n.armed, log: n.log.slice(-6), requests: n.nextId - 1, last: n.requests.slice(-3) };
}));

// Generators (spec.ts GENERATORS, FOCUS failTemplateUpdate / slowTemplateUpdate): arm when nothing is armed.
const unarmed = () => netState.current.armed === null;
export const seamFail = actions(() => (unarmed() ? [seamAction("failTemplateUpdate", "http500", 0), seamAction("failTemplateUpdate", "network", 0)] : []));
export const seamSlow = actions(() => (unarmed() ? [3000, 5000, 8000].map((ms) => seamAction("slowTemplateUpdate", "hold", ms)) : []));
