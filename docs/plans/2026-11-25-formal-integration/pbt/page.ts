// In-page DOM readers shared by the extractors and the custom action. They run only in the browser page (inside an
// extract() body or a custom action handler), never in Bombadil's verifier, which has no DOM. They only read.
// Selector status: JUSTIFIED = seen working in the R6 run, its trace or the D6/R6 specs; UNVERIFIED = no run has
// checked it against the product (treat what it reports as a lead).
import { getFingerprint } from "@antithesishq/bombadil/browser";

export type Pt = { x: number; y: number };

export const textOf = (e: Element | null): string => ((e && e.textContent) || "").trim();
const classOf = (e: Element): string => String(e.getAttribute("class") || "");

export const shownEls = (root: ParentNode, sel: string): HTMLElement[] =>
  (Array.from(root.querySelectorAll(sel)) as HTMLElement[]).filter((n) => n.offsetParent !== null);

// The element's centre when it is laid out and inside the viewport (R6 featureTargets centre()).
export const centreOf = (w: Window, e: Element): Pt | null => {
  const r = e.getBoundingClientRect();
  const inside = r.width > 0 && r.height > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= w.innerHeight && r.right <= w.innerWidth;
  return inside ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
};

// The element a real press at p lands on, overlays included. The R6 probe showed a press with no hover lands on an
// mstrmojo-Editor-curtain instead of the chip "x" (r6-results.md §5); this is how the spec sees that.
export const topAt = (d: Document, p: Pt): Element | null => d.elementFromPoint(p.x, p.y);
export const onTop = (d: Document, e: Element, p: Pt): boolean => {
  const top = topAt(d, p);
  return top !== null && (top === e || e.contains(top));
};

// Bombadil's own accessible name (aria-label, aria-labelledby text, title), as its click fingerprints record it.
export const nameOf = (e: Element): string => (getFingerprint(e).accessibleName || "").trim();

// JUSTIFIED (R6 goneBackIn chips()): the shown grid zones and their chips. "Metric Names" is a chip like the others.
export const ZONES = ["pageby", "rows", "columns", "metrics"];
export const CHIP = ".object-card-item-unit";
export const METRIC_NAMES = "Metric Names";
const zoneEls = (d: Document, zone: string): Element[] =>
  Array.from(d.querySelectorAll(".template-editor-content-" + zone)).filter((z) => (z as HTMLElement).offsetHeight > 0);
export const chipsIn = (d: Document, zone: string): string[] =>
  zoneEls(d, zone).flatMap((z) => Array.from(z.querySelectorAll(CHIP)).map(textOf));
export const allChips = (d: Document): string[] => ZONES.flatMap((z) => chipsIn(d, z));
export const zonesShown = (d: Document): boolean => ZONES.some((z) => zoneEls(d, z).length > 0);

// JUSTIFIED (R6 reportObjects() and its able-to-fail pass): Report Objects can be filtered by its search box or by
// its type control; a filtered list hides objects, so it says nothing about the rules.
export const roFiltered = (d: Document): boolean => {
  const box = d.querySelector(".reportObjectsContainer");
  const query = (box?.querySelector("input") as HTMLInputElement | null)?.value || "";
  return query !== "" || (textOf(box?.querySelector(".search-type") || null) || "All") !== "All";
};
// JUSTIFIED (R6): Report Objects' option names, or null when the list is not there.
// UNVERIFIED: a long list may be virtualized, rendering only some rows (observe-dom.js TODO(ro)).
export const roList = (d: Document): string[] | null => {
  const lists = Array.from(d.querySelectorAll('[role=listbox][aria-label^="Press Enter to browse"]'));
  const list = lists.find((l) => !l.closest("[role=tabpanel]"));
  return list ? Array.from(list.querySelectorAll("[role=option]")).map(textOf) : null;
};

// JUSTIFIED (R6 trace: role=button spans named "Undo", "Redo", "Pause Data Retrieval", "Resume Data Retrieval",
// clicked 76, 66, 5 and 60 times).
export const namedButton = (d: Document, name: string): HTMLElement | null =>
  shownEls(d, "[role=button], button").find((e) => nameOf(e) === name) || null;
// UNVERIFIED: how a disabled Undo shows (a "disabled" class or aria-disabled="true", R6's reset rule); never checked
// against a real disabled Undo. null when no Undo is found.
export const undoEnabled = (d: Document): boolean | null => {
  const marked = d.querySelector("[data-feature-id=report-authoring-toolbar-undo]");
  const e = marked || namedButton(d, "Undo");
  if (!e) return null;
  return !/disabled/.test(classOf(e)) && e.getAttribute("aria-disabled") !== "true";
};
export const isPaused = (d: Document): boolean => namedButton(d, "Resume Data Retrieval") !== null;
export const onEdit = (w: Window): boolean => w.location.pathname.endsWith("/edit");

// INV_ERR (D6): a visible dialog naming a server or engine error. JUSTIFIED (D6, R6: 9 onsets; T3.6: 7 runs).
export const ERROR_TEXT = /(error|failed|exception|iServerCode|-21\d{8})/i;
export const errorDialogs = (d: Document): HTMLElement[] =>
  shownEls(d, "[role=dialog], [role=alertdialog], .ant-modal, .mstrd-ErrorBox, .mstrd-ErrorDialog").filter((n) => ERROR_TEXT.test(n.innerText || ""));

// The save question "Do you want to save your report?" (Don't Save / Save / Cancel). JUSTIFIED by the round-2 probe
// (2026-11-26, r2-probe-direct-report): an mstrmojo editor `.mstrmojo-ConfirmSave-Editor.modal`, not a role=dialog,
// with Don't Save a `div.mstrmojo-Button.nosave[role=button]`. The T3.6 selectors (role=dialog, .ant-modal) never
// matched it, so CLOSE_DONT_SAVE could not reach Don't Save before round 2.
export const SAVE_QUESTION = ".mstrmojo-ConfirmSave-Editor, [role=dialog], [role=alertdialog], .ant-modal";
// Laid out, by its box: a position:fixed modal has offsetParent null, so shownEls would miss it.
const laidOut = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
export const saveQuestions = (d: Document): HTMLElement[] =>
  (Array.from(d.querySelectorAll(SAVE_QUESTION)) as HTMLElement[]).filter((n) => laidOut(n) && /do you want to save/i.test(n.innerText || ""));

// D6 selector with its icon-spinner fix: only a spinning indicator counts.
export const SPINNING = ".ant-spin-spinning, [aria-busy=true], [class*=spinner i]:not([class*=nested i]):not(.icon-spinner), .mstrd-LoadingIcon";
export const spinning = (d: Document): boolean => shownEls(d, SPINNING).length > 0;

// What the removal tracker (tracker.ts) shares with the other extractors, on window.__t32Gone.
export type Removed = { name: string; at: number };
export const removedNames = (w: Window, maxAgeMs: number): string[] => {
  const shared = (w as unknown as { __t32Gone?: { t: { removed: Removed[] } } }).__t32Gone;
  const now = Date.now();
  return (shared ? shared.t.removed : []).filter((r) => now - r.at <= maxAgeMs).map((r) => r.name);
};

// Runs an extractor body and returns the fallback if it throws: a throwing extractor leaves its cell empty, and an
// empty cell read by a generator ends the run with "no actions available" (R6 smoke run 2026-11-25).
export const safely = <T>(fallback: T, body: () => T): T => {
  try {
    return body();
  } catch {
    return fallback;
  }
};
