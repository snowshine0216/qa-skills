// Feature controls the default click generator cannot reach, read in the page each state (featureTargets).
// Why a chip "x" needs two clicks: Bombadil 0.8.0 has no hover or mouse-move action. Its Click sends mouseMoved,
// mousePressed and mouseReleased back to back (bombadil-browser actions.rs, v0.8.0), and the "x" is a hover overlay:
// a press with no settled hover lands on an mstrmojo-Editor-curtain and removes nothing (r6-results.md §5). So a
// target whose control is not on top at its point (elementFromPoint) is offered as a "hover" click, which leaves
// the mouse over the chip; once a later state shows the control on top it is offered "ready", with a high weight.
import { extract, getFingerprint, type Fingerprint } from "@antithesishq/bombadil/browser";
import { CHIP, centreOf, nameOf, onTop, removedNames, safely, shownEls, textOf, topAt, type Pt } from "./page.ts";
import { RECENT_REMOVAL_MS } from "./config.ts";

export type Kind = "x" | "chip" | "menu" | "removeAll" | "button" | "add" | "addWanted" | "folder" | "drag" | "close" | "dontSave";
// top: the fingerprint of the element on top at `point` in this state (what a real press there hits), for the
// safety rules (safety.ts safeTarget). For a ready control it is the control or a child of it.
export type Target = { kind: Kind; name: string; point: Pt; to: Pt | null; ready: boolean; fingerprint: Fingerprint; top: Fingerprint };

const topFingerprint = (d: Document, p: Pt, fallback: Fingerprint): Fingerprint => {
  const top = topAt(d, p);
  return top ? getFingerprint(top) : fallback;
};
const target = (d: Document, kind: Kind, name: string, point: Pt, fingerprint: Fingerprint, ready = true, to: Pt | null = null): Target =>
  ({ kind, name, point, to, ready, fingerprint, top: topFingerprint(d, point, fingerprint) });

// A hover-gated control: "ready" when it is on top at its centre; otherwise the click lands on whatever is on top
// (the curtain), and the fingerprint says so.
const gated = (d: Document, w: Window, kind: Kind, name: string, e: Element): Target[] => {
  const p = centreOf(w, e);
  const top = p && topAt(d, p);
  if (!p || !top) return [];
  const ready = onTop(d, e, p);
  return [target(d, kind, name, p, getFingerprint(ready ? e : top), ready)];
};

// Chip "x": span.clear-icon in a chip. JUSTIFIED (R6 featureTargets: 22,759 "x" entries over 14,378 states, about
// 1.6 per state for some 5 chips, so an "x" is often not laid out until its chip is hovered). A chip with no
// laid-out "x" becomes a "chip" target: spec.ts hovers it with synthetic events only (no click), see synthetic.ts.
const labelPoint = (w: Window, chip: Element): Pt | null => {
  const c = centreOf(w, chip);
  const r = chip.getBoundingClientRect();
  return c && { x: r.left + Math.min(16, r.width / 4), y: c.y };
};
const xTargets = (d: Document, w: Window) => Array.from(d.querySelectorAll(CHIP)).flatMap((chip) => {
  const x = chip.querySelector(".clear-icon");
  const xs = x ? gated(d, w, "x", textOf(chip), x) : [];
  const p = xs.length ? null : labelPoint(w, chip);
  return p ? [target(d, "chip", textOf(chip), p, getFingerprint(chip), false)] : xs;
});
// EDITOR ⋮ menu: span.editor-menu-menu-icon. JUSTIFIED as present (R6: 2,886 states); that a click opens its
// popover is UNVERIFIED (R6 never saw Remove All).
const menuTargets = (d: Document, w: Window) =>
  Array.from(d.querySelectorAll(".editor-menu-menu-icon")).flatMap((e) => gated(d, w, "menu", "editor menu", e));
// "Remove All" in the ⋮ popover (plans say "Clear all"). UNVERIFIED: never seen in any pilot trace.
const removeAllTargets = (d: Document, w: Window) =>
  shownEls(d, ".editor-menu-popover-content *, .ant-popover *, .ant-dropdown *, [role=menu] *")
    .filter((e) => !e.children.length && /^(remove all|clear all)$/i.test(textOf(e)) && !e.closest(".disabled"))
    .flatMap((e) => gated(d, w, "removeAll", textOf(e), e));
// Undo, Redo, Pause / Resume Data Retrieval. JUSTIFIED (R6 trace accessible names).
const BUTTONS = ["Undo", "Redo", "Pause Data Retrieval", "Resume Data Retrieval"];
const buttonTargets = (d: Document, w: Window) =>
  shownEls(d, "[role=button], button").filter((e) => BUTTONS.includes(nameOf(e))).flatMap((e) => gated(d, w, "button", nameOf(e), e));

// ALL OBJECTS rows: aria-label "Attribute, Region." (an add on double-click) or "Folder, X." (opens it). JUSTIFIED
// (R6 double-click targets and trace aria-labels). A row naming a recently removed object is the "add back".
const ROW_TYPE = /^(attribute|metric|derived|custom|consolidation|filter|prompt)/i;
const rowName = (label: string) => label.replace(/^[^,]*,\s*/, "").replace(/\.$/, "").trim();
const rowTargets = (d: Document, w: Window) => {
  const wanted = removedNames(w, RECENT_REMOVAL_MS);
  return Array.from(d.querySelectorAll(".objectBrowserContainer .object-item-container")).flatMap((e) => {
    const label = e.getAttribute("aria-label") || "";
    const kind: Kind | null = /^folder/i.test(label) ? "folder" : ROW_TYPE.test(label) ? (wanted.includes(rowName(label)) ? "addWanted" : "add") : null;
    const p = centreOf(w, e);
    return kind && p ? [target(d, kind, rowName(label), p, getFingerprint(e))] : [];
  });
};

// Drag a chip out onto REPORT OBJECTS (model: YouDragAChipToReportObjects, grid-only removal). MouseDrag presses
// with no mouse move first, so it is offered only while the chip's label is on top (the chip is hovered).
// UNVERIFIED: whether a CDP mouse drag starts the editor's react-dnd drag at all (tracker counts dragStarts/drops).
const dragTargets = (d: Document, w: Window) => {
  const list = d.querySelector(".reportObjectsContainer");
  const to = list && centreOf(w, list);
  if (!to) return [];
  return Array.from(d.querySelectorAll(CHIP)).flatMap((chip) => {
    const from = labelPoint(w, chip);
    const top = from && topAt(d, from);
    const onLabel = !!top && chip.contains(top) && !top.closest(".clear-icon");
    return from && onLabel ? [target(d, "drag", textOf(chip), from, getFingerprint(chip), true, to)] : [];
  });
};

// Title-bar Close (role=button "Close", y < 45). JUSTIFIED (R6 trace, y 19.5). Offered only with CLOSE_DONT_SAVE.
const closeTargets = (d: Document, w: Window) =>
  shownEls(d, "[role=button], button").filter((e) => nameOf(e) === "Close" && e.getBoundingClientRect().top < 45)
    .flatMap((e) => gated(d, w, "close", "Close", e));
// "Don't Save" inside the "Do you want to save your report?" dialog. Text JUSTIFIED (base probes P2/P3); markup
// UNVERIFIED. Save and Save As are never targets.
const dontSaveTargets = (d: Document, w: Window) =>
  shownEls(d, "[role=dialog], [role=alertdialog], .ant-modal").filter((n) => /do you want to save/i.test(n.innerText || ""))
    .flatMap((n) => shownEls(n, "button, [role=button]"))
    .filter((e) => /^don['’]?t save$/i.test(textOf(e)) || /^don['’]?t save$/i.test(nameOf(e)))
    .flatMap((e) => gated(d, w, "dontSave", "Don't Save", e));

const READERS = [xTargets, menuTargets, removeAllTargets, buttonTargets, rowTargets, dragTargets, closeTargets, dontSaveTargets];

export const featureTargets = extract((s) => safely<Target[]>([], () => {
  const all = READERS.flatMap((read) => safely<Target[]>([], () => read(s.document, s.window)));
  const w = s.window as unknown as { __t32Targets?: { now: Target[]; prev: Target[] } };
  w.__t32Targets = { now: all, prev: w.__t32Targets ? w.__t32Targets.now : [] };
  return all;
}));

// Burst bookkeeping for spec.ts burstRepeat: the click Bombadil just made, if it was a ready "x" or a JUSTIFIED
// button of the previous state, and how many times in a row it has been made.
// top: the element on top at the burst point now (the repeat must pass safety.ts safeTarget on it, not on the
// fingerprint the first click recorded).
export type Burst = { click: { fingerprint: Fingerprint; point: Pt } | null; kind: Kind | null; n: number; top: Fingerprint | null };
const BURSTABLE: Kind[] = ["x", "button", "removeAll"];
const NO_BURST: Burst = { click: null, kind: null, n: 0, top: null };
const samePoint = (a: { x: unknown; y: unknown }, b: Pt) => a.x === b.x && a.y === b.y;
export const burst = extract((s) => safely<Burst>(NO_BURST, () => {
  const w = s.window as unknown as { __t32Targets?: { prev: Target[] }; __t32Burst?: Burst };
  const last = s.lastAction;
  const was = w.__t32Burst || NO_BURST;
  const point = last && typeof last === "object" && "Click" in last ? last.Click.point : null;
  const prev = w.__t32Targets ? w.__t32Targets.prev : [];
  const hit = point && prev.find((t) => BURSTABLE.includes(t.kind) && t.ready && samePoint(point, t.point));
  const counted: Burst = !point ? NO_BURST
    : was.click && samePoint(point, was.click.point) ? { ...was, n: was.n + 1 }
    : hit ? { click: { fingerprint: hit.fingerprint, point: hit.point }, kind: hit.kind, n: 1, top: null } : NO_BURST;
  const top = counted.click ? topAt(s.document, counted.click.point) : null;
  const next: Burst = { ...counted, top: top ? getFingerprint(top) : null };
  w.__t32Burst = next;
  return next;
}));
