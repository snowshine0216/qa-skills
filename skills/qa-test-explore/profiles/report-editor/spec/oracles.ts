// Readings for INV_GRID_IN_REPORT (a model rule) and two product oracles, stale grid and panels vanish. Each
// returns what is wrong in this state; spec.ts turns them into "not wrong for longer than N seconds" properties,
// so a re-render in progress does not count.
import { extract } from "@antithesishq/bombadil/browser";
import { RECENT_REMOVAL_MS } from "./config.ts";
import { allChips, chipsIn, isPaused, METRIC_NAMES, onEdit, removedNames, roFiltered, roList, safely, shownEls, spinning, textOf, zonesShown } from "./page.ts";

// INV_GRID_IN_REPORT (model: G(wVer) ⊆ R(wVer), Report Objects is the base template): grid chips missing from an
// unfiltered Report Objects list. "Metric Names" is left out: whether Report Objects lists it is not settled.
// Selectors JUSTIFIED (R6); a virtualized long list is UNVERIFIED (page.ts roList).
export const gridNotInReport = extract((s) => safely<string[]>([], () => {
  const d = s.document;
  const ro = roList(d);
  if (!onEdit(s.window) || ro === null || roFiltered(d)) return [];
  return allChips(d).filter((n) => n !== METRIC_NAMES && !ro.includes(n));
}));

// Stale grid (product oracle): with data retrieval on and the grid showing headers, a rows/columns/metrics chip
// with no grid header, or a recently removed object still shown as a header. UNVERIFIED: the header selector (AG
// Grid header text or role=columnheader; R6's console shows AG Grid in the page) and that every row attribute
// shows as a header. Paused (a "Resume Data Retrieval" button, JUSTIFIED) and SQL view (no headers) are skipped.
const HEADERS = ".ag-header-cell-text, [role=columnheader]";
const headerMatches = (headers: string[], name: string) => headers.some((h) => h === name || h.startsWith(name + " "));
export const staleGrid = extract((s) => safely<string[]>([], () => {
  const d = s.document;
  if (!onEdit(s.window) || isPaused(d) || spinning(d)) return [];
  const headers = shownEls(d, HEADERS).map(textOf).filter(Boolean);
  if (headers.length === 0) return [];
  const chips = ["rows", "columns", "metrics"].flatMap((z) => chipsIn(d, z)).filter((n) => n !== METRIC_NAMES);
  const missing = chips.filter((n) => !headerMatches(headers, n)).map((n) => "no header for chip " + n);
  const shown = allChips(d);
  const extra = removedNames(s.window, RECENT_REMOVAL_MS)
    .filter((n) => !shown.includes(n) && headers.includes(n)).map((n) => "removed object still a header: " + n);
  return [...missing, ...extra];
}));

// Panels vanish (product oracle): on /edit with the editor toolbar up and nothing loading, none of the editor's
// panels shows, after they had shown on this page. Panels: the grid zones, REPORT OBJECTS, ALL OBJECTS and the
// EDITOR tab (all JUSTIFIED by R6). UNVERIFIED: that no legitimate state (a collapsed side panel) hides them all.
const PANELS = ".reportObjectsContainer, .objectBrowserContainer";
const editorTabShown = (d: Document) => shownEls(d, "[role=tab]").some((e) => textOf(e) === "EDITOR");
export const panelsGone = extract((s) => safely(false, () => {
  const d = s.document;
  const w = s.window as unknown as { __t32PanelsSeen?: boolean };
  const toolbar = d.querySelector("[data-feature-id=report-authoring-toolbar-undo]") !== null;
  if (!onEdit(s.window) || !toolbar || spinning(d)) return false;
  const shown = zonesShown(d) || shownEls(d, PANELS).length > 0 || editorTabShown(d);
  w.__t32PanelsSeen = w.__t32PanelsSeen || shown;
  return w.__t32PanelsSeen === true && !shown;
}));
