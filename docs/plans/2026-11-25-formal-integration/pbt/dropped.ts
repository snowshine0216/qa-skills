// CLICK_DROPPED in the page (catalog F4/F5; BCIN-10935): dropRules.ts over the chip "x" presses (capture phase,
// span.clear-icon in a chip, JUSTIFIED by R6), the request log (net.ts) and the grid chips (page.ts). Per page, on
// window.__t33Drop, replaced and never edited in place.
import { always } from "@antithesishq/bombadil";
import { extract } from "@antithesishq/bombadil/browser";
import { dropStep, type XClick } from "./dropRules.ts";
import { netOf } from "./net.ts";
import { allChips, CHIP, errorDialogs, safely, textOf } from "./page.ts";
import { busyNow } from "./safety.ts";

type Stats = { pressed: number; resolved: number; dropped: number; syntheticDropped: number; busyDropped: number };
type Holder = { clicks: XClick[]; stats: Stats };
const ZERO: Stats = { pressed: 0, resolved: 0, dropped: 0, syntheticDropped: 0, busyDropped: 0 };

const install = (d: Document): Holder => {
  const hold: Holder = { clicks: [], stats: ZERO };
  d.addEventListener("click", (ev) => {
    const el = ev.target as HTMLElement | null;
    const x = el && typeof el.closest === "function" ? el.closest(CHIP + " .clear-icon") : null;
    if (!x) return;
    const quiet = !busyNow(d) && errorDialogs(d).length === 0;
    hold.clicks = [...hold.clicks, { name: textOf(x.closest(CHIP)), at: Date.now(), trusted: ev.isTrusted, quiet }];
    hold.stats = { ...hold.stats, pressed: hold.stats.pressed + 1 };
  }, true);
  return hold;
};

export type DropReading = { dropped: string[]; stats: Stats };
export const dropReading = extract((s) => safely<DropReading>({ dropped: [], stats: ZERO }, () => {
  const w = s.window as unknown as { __t33Drop?: Holder };
  const hold = w.__t33Drop || (w.__t33Drop = install(s.document));
  const r = dropStep(hold.clicks, { now: Date.now(), requests: netOf(s.window).requests, chips: allChips(s.document) });
  const st = hold.stats;
  hold.clicks = r.pending;
  hold.stats = { ...st, resolved: st.resolved + r.resolved, dropped: st.dropped + r.dropped.length, syntheticDropped: st.syntheticDropped + r.syntheticDropped, busyDropped: st.busyDropped + r.busyDropped };
  return { dropped: r.dropped, stats: hold.stats };
}));

// CLICK_DROPPED (catalog property): a trusted chip "x" press, made while nothing was busy, that sent no request and
// left the chip in the grid DROP_MS later.
export const CLICK_DROPPED = always(() => dropReading.current.dropped.length === 0);
