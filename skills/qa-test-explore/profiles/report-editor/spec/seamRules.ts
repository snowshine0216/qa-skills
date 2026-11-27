// Pure rules for the network seams (round 2, owner decision b, 2026-11-26) and the page's request log. A seam is a
// one-shot interceptor on the page's own next template update: PUT api/model/reports/<id> (seen for a report-mode
// "x" on 2026-11-26, r2-probe-direct-report: PUT .../model/reports/<id> 200, then POST .../manipulations 200).
// failTemplateUpdate answers it with a server error (http500) or a network failure (network, "Failed to fetch",
// BCIN-10888); slowTemplateUpdate holds it 3-8 s and then lets it through (BCIN-10935). Nothing is ever sent to the
// server by a seam: it only fails or delays a request the page itself made. No imports, no DOM: net.ts runs these in
// the page; vitest tests them.

export type SeamKind = "failTemplateUpdate" | "slowTemplateUpdate";
export type SeamMode = "http500" | "network" | "hold";
export type Seam = { kind: SeamKind; mode: SeamMode; holdMs: number; armedAt: number };
export type SeamEvent =
  | { type: "armed" | "ignored"; at: number; kind: SeamKind; mode: SeamMode; holdMs: number }
  | { type: "hit"; at: number; kind: SeamKind; mode: SeamMode; holdMs: number; method: string; path: string };
export type ReqEntry = { id: number; at: number; method: string; path: string; seam: string | null; status: number | null };
export type Net = { armed: Seam | null; log: SeamEvent[]; requests: ReqEntry[]; nextId: number };

const MODES: { [K in SeamKind]: SeamMode[] } = { failTemplateUpdate: ["http500", "network"], slowTemplateUpdate: ["hold"] };
export const HOLD_MIN_MS = 3000;
export const HOLD_MAX_MS = 8000;
const KEEP_REQUESTS = 40;
const KEEP_LOG = 30;
const TEMPLATE_UPDATE = /\/api\/model\/reports\/[0-9A-F]{32}$/i;
// Requests that are not edits: analytics and the object search an "x" also fires.
const NOT_EDIT = /\/api\/(pendo|metadataSearches)\b/i;

export const emptyNet = (): Net => ({ armed: null, log: [], requests: [], nextId: 1 });
export const maskPath = (url: string): string =>
  url.replace(/^[a-z]+:\/\/[^/]+/i, "").split(/[?#]/)[0].replace(/[0-9A-F]{32}/gi, "<id>");
const rawPath = (url: string): string => url.replace(/^[a-z]+:\/\/[^/]+/i, "").split(/[?#]/)[0];
export const isTemplateUpdate = (method: string, url: string): boolean => method.toUpperCase() === "PUT" && TEMPLATE_UPDATE.test(rawPath(url));

export const seamOf = (kind: string, mode: string, holdMs: number, now: number): Seam | null => {
  const modes = (MODES as { [k: string]: SeamMode[] | undefined })[kind];
  if (!modes || !modes.includes(mode as SeamMode)) return null;
  const hold = kind === "slowTemplateUpdate" ? Math.min(HOLD_MAX_MS, Math.max(HOLD_MIN_MS, holdMs)) : 0;
  return { kind: kind as SeamKind, mode: mode as SeamMode, holdMs: hold, armedAt: now };
};

const logged = (net: Net, e: SeamEvent): Net => ({ ...net, log: [...net.log, e].slice(-KEEP_LOG) });
const eventOf = (type: "armed" | "ignored", s: Seam): SeamEvent => ({ type, at: s.armedAt, kind: s.kind, mode: s.mode, holdMs: s.holdMs });

export const arm = (net: Net, seam: Seam): Net =>
  net.armed ? logged(net, eventOf("ignored", seam)) : logged({ ...net, armed: seam }, eventOf("armed", seam));

// A request the page starts: logged; the armed seam takes the first template update. Returns the seam that applies.
export const onRequest = (net: Net, method: string, url: string, now: number): [Net, Seam | null] => {
  const seam = net.armed && isTemplateUpdate(method, url) ? net.armed : null;
  const path = maskPath(url);
  const entry: ReqEntry = { id: net.nextId, at: now, method: method.toUpperCase(), path, seam: seam ? seam.kind + "/" + seam.mode : null, status: null };
  const next: Net = { ...net, armed: seam ? null : net.armed, requests: [...net.requests, entry].slice(-KEEP_REQUESTS), nextId: net.nextId + 1 };
  if (!seam) return [next, null];
  return [logged(next, { type: "hit", at: now, kind: seam.kind, mode: seam.mode, holdMs: seam.holdMs, method: entry.method, path }), seam];
};

// The response status (0 for a network failure) of request `id`, if it is still in the log.
export const onResponse = (net: Net, id: number, status: number): Net =>
  net.requests.some((r) => r.id === id) ? { ...net, requests: net.requests.map((r) => (r.id === id ? { ...r, status } : r)) } : net;

// The page's edit requests (any method but GET/HEAD/OPTIONS, analytics and object search left out) started at or after `since`.
export const editRequests = (requests: ReqEntry[], since: number): ReqEntry[] =>
  requests.filter((r) => r.at >= since && !/^(GET|HEAD|OPTIONS)$/.test(r.method) && !NOT_EDIT.test(r.path));
