// Pure reading for CLICK_DROPPED (catalog F4/F5; BCIN-10935: while a removal's template update is pending, a further
// "x" makes the chip vanish for a few seconds, sends no request, and the chip comes back with no feedback). A trusted
// "x" press made while nothing was busy and no dialog was up is dropped when, DROP_MS later, the chip is still in the
// grid and the page sent no request for it. In report mode each "x" sends its own template update, so only a
// template update started after the press counts; in grid mode (no template update in the log) any edit request
// does. DROP_MS is longer than the slow seam's longest hold (8 s), so a queued request still counts.
// Synthetic presses (isTrusted false) and busy ones are counted apart and never break the property: whether the
// editor acts on synthetic events is UNVERIFIED, so their count is the live able-to-fail signal of this reading.
// No imports, no DOM: dropped.ts runs it in the page; vitest tests it.

type Req = { at: number; method: string; path: string };
export type XClick = { name: string; at: number; trusted: boolean; quiet: boolean };
export type DropView = { now: number; requests: Req[]; chips: string[] };
export type DropResult = { pending: XClick[]; dropped: string[]; syntheticDropped: number; busyDropped: number; resolved: number };

export const DROP_MS = 10000;
const TEMPLATE_PUT = (r: Req) => r.method === "PUT" && /\/api\/model\/reports\/<id>$/.test(r.path);
const EDIT = (r: Req) => !/^(GET|HEAD|OPTIONS)$/.test(r.method) && !/\/api\/(pendo|metadataSearches)\b/i.test(r.path);

const sentFor = (c: XClick, requests: Req[]): boolean => {
  const own = requests.some(TEMPLATE_PUT) ? TEMPLATE_PUT : EDIT;
  return requests.some((r) => r.at >= c.at && r.at <= c.at + DROP_MS && own(r));
};

export const dropStep = (clicks: XClick[], v: DropView): DropResult => {
  const due = clicks.filter((c) => v.now - c.at >= DROP_MS);
  const lost = due.filter((c) => !sentFor(c, v.requests) && v.chips.includes(c.name));
  const counts = lost.filter((c) => c.trusted && c.quiet);
  return {
    pending: clicks.filter((c) => v.now - c.at < DROP_MS),
    dropped: counts.map((c) => `x on ${c.name}: no request, still in the grid ${DROP_MS / 1000} s later`),
    syntheticDropped: lost.filter((c) => !c.trusted).length,
    busyDropped: lost.filter((c) => c.trusted && !c.quiet).length,
    resolved: due.length,
  };
};
