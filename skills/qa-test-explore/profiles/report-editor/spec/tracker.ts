// The removal tracker behind INV_GONE_STAYS_GONE and INV_RFR_RESETS_UNDO (R6 goneBackIn, extended). Capture-phase
// listeners, installed once per page by the extractor, record each removal; every state capture then reads the
// page against what was removed. State lives on window.__t32Gone and is replaced, never edited in place.
// Selectors: chip "x" span.clear-icon JUSTIFIED (R6); Remove All / Don't Save text and the Undo state UNVERIFIED.
import { extract } from "@antithesishq/bombadil/browser";
import { GONE_STAYED_MS, RECENT_REMOVAL_MS, UNDO_GIVE_UP_MS, UNDO_SETTLE_MS } from "./config.ts";
import { allChips, CHIP, chipsIn, METRIC_NAMES, onEdit, roFiltered, roList, spinning, textOf, undoEnabled, type Removed } from "./page.ts";

type Entry = { name: string; via: string; at: number; seenGone: boolean };
type Pending = { names: string[]; at: number; appliedAt: number | null };
const STAT_KEYS = ["xTrusted", "xSynthetic", "removeAll", "tracked", "resets", "checked", "skipped", "undoChecked", "undoUnapplied", "dragStarts", "drops", "dontSave"] as const;
type Stats = { [K in (typeof STAT_KEYS)[number]]: number };
type Tracker = { entries: Entry[]; pending: Pending | null; removed: Removed[]; stats: Stats };
type Holder = { t: Tracker };
export type TrackerReading = { gone: string[]; undoArmed: string[]; stats: Stats; watch: string[] };

const X_ICON = CHIP + " .clear-icon";
// Only a click on a control outside the object panels can be another edit that arms Undo. Clicks on plain overlay
// divs (the curtain a hover-less press lands on, "body > div[10] > div[1]" in run t32-grid-F4-r2), on chip "x"
// icons, or anywhere in REPORT OBJECTS / ALL OBJECTS (selecting, browsing folders) keep the pending Undo reading;
// in r2 such clicks dropped it every time (undoChecked 0).
const CONTROL = "button, [role=button], [role=menuitem], [role=tab], [role=switch], [role=checkbox], a, input";
const PANELS = ".reportObjectsContainer, .objectBrowserContainer";
const mayEdit = (el: HTMLElement) => el.closest(X_ICON) === null && el.closest(PANELS) === null && el.closest(CONTROL) !== null;
const zeroStats = (): Stats => Object.fromEntries(STAT_KEYS.map((k) => [k, 0])) as Stats;
const fresh = (): Tracker => ({ entries: [], pending: null, removed: [], stats: zeroStats() });
const bump = (t: Tracker, key: keyof Stats, by = 1): Tracker => ({ ...t, stats: { ...t.stats, [key]: t.stats[key] + by } });
// Undo/Redo, an add, a drop or leaving the editor: the tracked set starts over (R6).
const reset = (t: Tracker): Tracker => bump({ ...t, entries: [], pending: null }, "resets");

const removedNow = (t: Tracker, names: string[], via: string, now: number): Tracker => {
  const ns = names.filter(Boolean);
  const keep = t.removed.filter((r) => now - r.at <= RECENT_REMOVAL_MS && !ns.includes(r.name));
  return bump({
    ...t,
    entries: [...t.entries, ...ns.map((name) => ({ name, via, at: now, seenGone: false }))],
    pending: { names: [...(t.pending ? t.pending.names : []), ...ns], at: now, appliedAt: null },
    removed: [...keep, ...ns.map((name) => ({ name, at: now }))],
  }, "tracked", ns.length);
};

// "x" on Metric Names removes every metric (C2).
const xClicked = (t: Tracker, d: Document, x: Element, trusted: boolean): Tracker => {
  const name = textOf(x.closest(CHIP));
  const names = name === METRIC_NAMES ? chipsIn(d, "metrics") : [name];
  return removedNow(bump(t, trusted ? "xTrusted" : "xSynthetic"), names, trusted ? "x" : "x-synthetic", Date.now());
};
const gridObjects = (d: Document) => allChips(d).filter((n) => n !== METRIC_NAMES);
const clickText = (el: HTMLElement): string =>
  [el, el.parentElement, el.parentElement?.parentElement].map((n) => ((n && n.innerText) || "").trim())
    .find((t) => /^(remove all|clear all|add\b.*|don['’]?t save)$/i.test(t)) || "";
const liveUndoRedo = (el: HTMLElement): boolean => {
  const b = el.closest("[data-feature-id*=undo], [data-feature-id*=redo]");
  return b !== null && !/disabled/.test(String(b.getAttribute("class"))) && b.getAttribute("aria-disabled") !== "true";
};

const onClick = (t: Tracker, d: Document, ev: Event): Tracker => {
  const el = ev.target as HTMLElement | null;
  if (!el || !el.closest) return t;
  const x = el.closest(X_ICON);
  if (x) return xClicked(t, d, x, ev.isTrusted);
  const text = clickText(el);
  if (/^(remove all|clear all)$/i.test(text) && !el.closest(".disabled")) return removedNow(bump(t, "removeAll"), gridObjects(d), "removeAll", Date.now());
  if (/^don['’]?t save$/i.test(text)) return bump(t, "dontSave");
  if (/^add\b/i.test(text) || liveUndoRedo(el)) return reset(t);
  // Any other edit may arm Undo by itself, so the pending Undo reading can no longer be tied to the removal.
  return mayEdit(el) ? { ...t, pending: null } : t;
};
// A double-click adds only on an object row (aria-label "Attribute, Region." / "Metric, Cost."), not on a folder.
const onDblClick = (t: Tracker, ev: Event): Tracker => {
  const row = (ev.target as HTMLElement | null)?.closest?.(".objectBrowserContainer .object-item-container");
  const adds = row && /^(attribute|metric|derived|custom|consolidation|filter|prompt)/i.test(row.getAttribute("aria-label") || "");
  return adds ? reset(t) : t;
};

const install = (d: Document): Holder => {
  const hold: Holder = { t: fresh() };
  const on = (type: string, step: (t: Tracker, ev: Event) => Tracker) =>
    d.addEventListener(type, (ev) => { hold.t = step(hold.t, ev); }, true);
  on("click", (t, ev) => onClick(t, d, ev));
  on("dblclick", onDblClick);
  on("dragstart", (t) => bump(t, "dragStarts"));
  on("drop", (t) => reset(bump(t, "drops")));
  return hold;
};

// INV_GONE_STAYS_GONE, browser form: a tracked object is "back" (left Report Objects, then returned) or "stayed"
// (still there GONE_STAYED_MS after the click).
const goneCheck = (t: Tracker, ro: string[], now: number): [Tracker, string[]] => {
  const entries = t.entries.map((e) => (ro.includes(e.name) ? e : { ...e, seenGone: true }));
  const gone = entries.filter((e) => ro.includes(e.name) && (e.seenGone || now - e.at > GONE_STAYED_MS))
    .map((e) => e.name + " " + (e.seenGone ? "back" : "stayed") + " (" + e.via + ")");
  return [bump({ ...t, entries }, "checked"), gone];
};

// INV_RFR_RESETS_UNDO, browser form: once the grid shows the removal (and UNDO_SETTLE_MS later, with no spinner),
// Undo is read once. A removal the grid never shows is dropped after UNDO_GIVE_UP_MS.
const undoCheck = (t: Tracker, d: Document, now: number): [Tracker, string[]] => {
  const p = t.pending;
  if (!p) return [t, []];
  const chips = allChips(d);
  const applied = p.names.every((n) => !chips.includes(n));
  if (!applied) return now - p.at > UNDO_GIVE_UP_MS ? [bump({ ...t, pending: null }, "undoUnapplied"), []] : [t, []];
  if (p.appliedAt === null) return [{ ...t, pending: { ...p, appliedAt: now } }, []];
  if (now - p.appliedAt < UNDO_SETTLE_MS || spinning(d)) return [t, []];
  const armed = undoEnabled(d) === true ? ["Undo enabled after removing " + p.names.join(", ")] : [];
  return [bump({ ...t, pending: null }, "undoChecked"), armed];
};

// What the tracker is watching, for the trace: "<name> <age>s <in Report Objects: ro | gone | ?>".
const watchOf = (t: Tracker, ro: string[] | null, now: number): string[] =>
  t.entries.slice(-12).map((e) => e.name + " " + Math.round((now - e.at) / 1000) + "s " + (ro === null ? "?" : ro.includes(e.name) ? "ro" : "gone"));
const reading = (t: Tracker, ro: string[] | null, now: number, gone: string[], undoArmed: string[]): TrackerReading =>
  ({ gone, undoArmed, stats: t.stats, watch: watchOf(t, ro, now) });

// Leaving the editor starts over. A state with no readable, unfiltered Report Objects list (still loading, or a
// dialog's own list on top) says nothing and is skipped; it does not reset (the first live run, 2026-11-25 08:25Z,
// lost every early removal that way).
const evaluate = (t: Tracker, d: Document, w: Window, now: number): [Tracker, TrackerReading] => {
  if (!onEdit(w)) {
    const left = t.entries.length || t.pending ? reset(t) : t;
    return [left, reading(left, null, now, [], [])];
  }
  const [afterUndo, undoArmed] = undoCheck(t, d, now);
  const ro = roList(d);
  if (ro === null || roFiltered(d)) {
    const skipped = bump(afterUndo, "skipped");
    return [skipped, reading(skipped, null, now, [], undoArmed)];
  }
  const [next, gone] = goneCheck(afterUndo, ro, now);
  return [next, reading(next, ro, now, gone, undoArmed)];
};

// Reads the cell null-safely: a throw would leave the cell empty and end the run (R6 smoke run). A tracker error
// shows up as a gone violation, so it cannot pass silently.
export const tracker = extract((s): TrackerReading => {
  try {
    const w = s.window as unknown as { __t32Gone?: Holder };
    const hold = w.__t32Gone || (w.__t32Gone = install(s.document));
    const [next, reading] = evaluate(hold.t, s.document, s.window, Date.now());
    hold.t = next;
    return reading;
  } catch (e) {
    return { gone: ["tracker error: " + String(e).slice(0, 200)], undoArmed: [], stats: zeroStats(), watch: [] };
  }
});
