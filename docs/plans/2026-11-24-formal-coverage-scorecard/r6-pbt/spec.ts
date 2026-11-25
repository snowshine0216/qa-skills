// Current version. The counted run (2026-11-25T03:16Z) used spec.as-run-20261125T0316Z.ts. This file adds the
// fixes from the able-to-fail pass (REPORT OBJECTS filter controls out of reach, reset only on an enabled Undo/Redo or
// a double-click on an object row, 10 s "stayed" window, tracker counters); it has not had a 10-minute run. Even so,
// the browser able-to-fail check (grid mode, where the rule must break) did not break: Bombadil's clicks rarely land
// on the chip "x" (r6-results.md §5).
// R6 pilot (SPEC-r6-pilot item 5): BCIN-6386 "x" button, report mode. The D6 measurement spec
// (docs/plans/2026-11-24-formal-coverage-base-model/measure/spec.ts) plus one feature rule named after the model's
// INV_GONE_STAYS_GONE (output/qa-test-plan/BCIN-6386-formal/model/XButtonRemoveOnBase.tla).
// Changes from D6 (smoke run 2026-11-25 on 11.7.0100): "Remove All" (the EDITOR ⋮ menu item, plans call it "Clear
// all") and a bare "Remove"/"Clear" are allowed, since a removal is a working-instance edit that only Save commits
// (Q4), and Save stays blocked. Newly blocked: Add to Favorites (ADR 0057 lists it; D6's list missed it), Run in
// Background and Go to your Library home (both leave --allow-url), File > New Report and Help (leave), Bookmarks
// and Create Datamart (write). The execution overlay ("Cancel" / "Run in Background") now counts as busy.
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
} from "@antithesishq/bombadil/browser/defaults/properties";
import { scroll, clicks, inputs, waitOnce, reload } from "@antithesishq/bombadil/browser/defaults/actions";
import { always, now, eventually } from "@antithesishq/bombadil";
import { actions, extract, weighted } from "@antithesishq/bombadil/browser";

const onLoginPage = extract((s) => s.window.location.pathname.includes("/auth/"));

// INV_ERR: an error dialog naming a server or engine error is visible.
const errorDialog = extract((s) => {
  const nodes = Array.from(s.document.querySelectorAll("[role=dialog], [role=alertdialog], .ant-modal, .mstrd-ErrorBox, .mstrd-ErrorDialog"));
  const visible = nodes.filter((n) => (n as HTMLElement).offsetParent !== null);
  const hit = visible.map((n) => (n as HTMLElement).innerText || "").find((t) => /(error|failed|exception|iServerCode|-21\d{8})/i.test(t));
  return hit ? hit.slice(0, 300) : null;
});
export const INV_ERR_noServerErrorDialog = always(() => errorDialog.current === null);

// INV_LOAD: a loading indicator always clears within 60 seconds (D6 selector, with its icon-spinner fix).
const SPINNING = ".ant-spin-spinning, [aria-busy=true], [class*=spinner i]:not([class*=nested i]):not(.icon-spinner), .mstrd-LoadingIcon";
const loading = extract((s) => Array.from(s.document.querySelectorAll(SPINNING)).some((n) => (n as HTMLElement).offsetParent !== null));
export const INV_LOAD_spinnerClears = always(now(() => loading.current).implies(eventually(() => !loading.current).within(60, "seconds")));

// Destructive or session-ending controls are never clicked. "Remove All" is the one allowed "remove".
const BLOCK = /(delete|remove|share|save|duplicate|add to library|log ?out|sign ?out|subscri|export|send|email|account|preferences|reset|clear|microstrategy tutorial|my reports|favorite|run in background|library home|new report|datamart|bookmark|help)/i;
const ALLOW = /^\s*(remove all|remove|clear|clear all)\s*$/i;
const label = (f: any) => [f?.textContent, f?.accessibleName, f?.id, f?.testId, f?.nameAttr].filter(Boolean).join(" ");
const promptOpen = extract((s) => Array.from(s.document.querySelectorAll(".mstrPromptEditor, [class*=PromptEditor]")).some((n) => (n as HTMLElement).offsetParent !== null));
const PROMPT_EXIT = /(cancel|close)/i;
const allowed = (f: any) => ALLOW.test(f?.textContent || "") || ALLOW.test(f?.accessibleName || "");
// While a server-error dialog is up, its OK goes to Library home (outside the boundary, which ends the run): block
// OK there and recover with Reload instead (recoverFromError below). The INV_ERR violation still counts.
const errorOk = (f: any) => errorDialog.current !== null && /^ok$/i.test((f?.textContent || f?.accessibleName || "").trim());
const blocked = (f: any) => (BLOCK.test(label(f)) && !allowed(f)) || (promptOpen.current && PROMPT_EXIT.test(label(f))) || errorOk(f);
// The editor's title-bar Close (div, y < 45) goes to the app home when the editor was opened directly: outside the
// boundary, which ends the run. Dialog Close buttons stay clickable.
const titleClose = (a: any) => /^close$/i.test(a.Click.fingerprint?.accessibleName || a.Click.fingerprint?.accessible_name || "") && typeof a.Click.point?.y === "number" && a.Click.point.y < 45;
// Consumption's Edit under this application opens the editor without the /app/config/<app> prefix (seen 3 of 3 on
// 2026-11-25 with APP_R6PILOT_BCIN6386_ReportMode): outside the boundary, so it would end the run. Kept as a lead.
const consumptionEdit = (a: any) => /^edit$/i.test(a.Click.fingerprint?.accessibleName || a.Click.fingerprint?.accessible_name || "") && typeof a.Click.point?.y === "number" && a.Click.point.y < 45;
// REPORT OBJECTS' search box and type control are kept out of reach: typed text or a type filter hides objects, and
// the rule skips such states, which left it inert (able-to-fail pass, 2026-11-25).
const roFilterBoxes = extract((s) => Array.from(s.document.querySelectorAll(".reportObjectsContainer input, .reportObjectsContainer .search-type"))
  .map((e) => { const r = e.getBoundingClientRect(); return { left: r.left - 2, top: r.top - 2, right: r.right + 2, bottom: r.bottom + 2 }; }));
const inRoFilter = (a: any) => { const p = a.Click.point; return typeof p?.x === "number" && (roFilterBoxes.current || []).some((b: any) => p.x >= b.left && p.x <= b.right && p.y >= b.top && p.y <= b.bottom); };
const safeClicks = clicks.filter((a: any) => !(a && a.Click && (blocked(a.Click.fingerprint) || titleClose(a) || consumptionEdit(a) || inRoFilter(a))));

// Feature controls the default generator cannot see: the chip "x" (span.clear-icon) and the EDITOR ⋮ menu
// (span.editor-menu-menu-icon) carry no role, so Bombadil's clicks skip them. "Remove All" sits in the ⋮ popover.
// Double-click on an ALL OBJECTS item adds it back (or opens a folder), which gives "until re-added" a path.
const featureTargets = extract((s) => {
  const w = s.window;
  const centre = (e: Element) => {
    const r = e.getBoundingClientRect();
    const ok = r.width > 0 && r.height > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= w.innerHeight && r.right <= w.innerWidth;
    return ok ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  };
  const all = (sel: string) => Array.from(s.document.querySelectorAll(sel));
  const xs = all(".object-card-item-unit .clear-icon").map((e) => ({ kind: "x", name: (e.closest(".object-card-item-unit")?.textContent || "").trim(), point: centre(e) }));
  const menu = all(".editor-menu-menu-icon").map((e) => ({ kind: "menu", name: "editor menu", point: centre(e) }));
  const removeAll = all(".editor-menu-popover-content *")
    .filter((e) => !e.children.length && (e.textContent || "").trim() === "Remove All" && !e.closest(".disabled"))
    .map((e) => ({ kind: "removeAll", name: "Remove All", point: centre(e) }));
  const objects = all(".objectBrowserContainer .object-item-container")
    .map((e) => ({ kind: "dbl", name: e.getAttribute("aria-label") || (e.textContent || "").trim(), point: centre(e) }));
  return [...xs, ...menu, ...removeAll, ...objects].filter((t) => t.point !== null);
});
const clickOf = (t: any) => ({ Click: { fingerprint: { tag: "span", accessible_name: t.kind + ": " + t.name }, point: t.point } });
const featureClicks = actions(() => (featureTargets.current || []).filter((t: any) => t.kind !== "dbl").map(clickOf));
const objectDoubleClicks = actions(() => (featureTargets.current || []).filter((t: any) => t.kind === "dbl")
  .map((t: any) => ({ DoubleClick: clickOf(t).Click })));

export const INV_SESSION_kept = always(() => !onLoginPage.current);
const busy = extract((s) => {
  const visible = (sel: string) => Array.from(s.document.querySelectorAll(sel)).filter((n) => (n as HTMLElement).offsetParent !== null);
  const spinning = visible(SPINNING).length > 0;
  const executing = visible("[data-feature-id=content-execution-cancel], button, [role=button]")
    .some((n) => (n as HTMLElement).matches("[data-feature-id=content-execution-cancel]") || /^run in background$/i.test(((n as HTMLElement).innerText || "").trim()));
  if (executing) return true;
  const toast = visible(".ant-message, .ant-notification, [role=status], [role=alert], [class*=toast i]")
    .some((n) => /(loading|canceling|cancelling|processing|executing|please wait)/i.test((n as HTMLElement).innerText || ""));
  return spinning || toast;
});
export const INV_BUSY_clears = always(now(() => busy.current).implies(eventually(() => !busy.current).within(90, "seconds")));

// INV_GONE_STAYS_GONE (model: screen in {author, consume} => ext.gone ∩ R(wVer) = {}), browser form:
// within one editor session, an object removed by a dropzone "x" (or every object, by "Remove All"; all metrics, by
// "x" on Metric Names) is not in REPORT OBJECTS until it is added back. The app runs in report mode
// (APP_BCIN6386_ReportMode, dropZoneRemoveFromReportByDefault = true). Leaving the editor, a reload, Undo/Redo or any
// add gesture resets the tracked set (Q4: leaving discards the edit, so it is out of scope here).
// A violation names the object and how: "back" (left Report Objects, then returned) or "stayed" (still there 10 s
// after the click; 10 s). The tracker is a capture-phase listener installed once per page by this extractor. The property
// reads the cell null-safely: before the first capture the cell is empty, and a throw there ends the run with
// "no actions available" (smoke run 2026-11-25).
const goneBack = extract((s) => {
  try { return goneBackIn(s); } catch (e) { return ["tracker error: " + String(e).slice(0, 200)]; }
});
const goneBackIn = (s: any): string[] => {
  const w = s.window as any;
  const d = s.document;
  const visibleZone = (c: string) => Array.from(d.querySelectorAll(".template-editor-content-" + c)).filter((e) => (e as HTMLElement).offsetHeight > 0);
  const chips = (c: string) => visibleZone(c).flatMap((z) => Array.from(z.querySelectorAll(".object-card-item-unit")).map((u) => (u.textContent || "").trim()));
  const reportObjects = () => {
    const list = Array.from(d.querySelectorAll('[role=listbox][aria-label^="Press Enter to browse"]')).find((l) => !l.closest("[role=tabpanel]"));
    return list ? Array.from(list.querySelectorAll("[role=option]")).map((o) => (o.textContent || "").trim()) : null;
  };
  if (!w.__bcinGone) {
    const t = { entries: [] as any[], resets: 0, tracked: 0, checked: 0, skipped: 0 };
    const reset = () => { t.entries = []; t.resets += 1; };
    const track = (names: string[], via: string) => { t.tracked += names.length; t.entries = [...t.entries, ...names.filter(Boolean).map((name) => ({ name, via, at: Date.now(), seenGone: false }))]; };
    d.addEventListener("click", (ev) => {
      const el = ev.target as HTMLElement | null;
      if (!el || !el.closest) return;
      const x = el.closest(".object-card-item-unit span.clear-icon, .object-card-item-unit .clear-icon");
      if (x) {
        const name = (x.closest(".object-card-item-unit")?.textContent || "").trim();
        track(name === "Metric Names" ? chips("metrics") : [name], "x");
        return;
      }
      const texts = [el, el.parentElement, el.parentElement?.parentElement].map((n) => ((n as HTMLElement | null)?.innerText || "").trim());
      const text = texts.find((t) => /^(remove all|add\b.*)$/i.test(t)) || "";
      if (/^remove all$/i.test(text) && !el.closest(".disabled")) {
        track(["pageby", "rows", "columns", "metrics"].flatMap(chips).filter((n) => n !== "Metric Names"), "removeAll");
        return;
      }
      const undoRedo = el.closest("[data-feature-id*=undo], [data-feature-id*=redo]") as HTMLElement | null;
      const undoLive = undoRedo !== null && !/disabled/.test(undoRedo.className) && undoRedo.getAttribute("aria-disabled") !== "true";
      if (/^add\b/i.test(text) || undoLive) reset();
    }, true);
    // A double-click adds only on an object row (aria-label "Attribute, Region." / "Metric, Cost."), not on a folder.
    d.addEventListener("dblclick", (ev) => {
      const row = (ev.target as HTMLElement)?.closest?.(".objectBrowserContainer .object-item-container");
      if (row && /^(attribute|metric|derived|custom|consolidation|filter|prompt)/i.test(row.getAttribute("aria-label") || "")) reset();
    }, true);
    d.addEventListener("drop", reset, true);
    w.__bcinGone = { t, reset };
  }
  const { t, reset } = w.__bcinGone;
  const ro = reportObjects();
  if (ro === null || !w.location.pathname.endsWith("/edit")) { if (t.entries.length) reset(); return []; }
  // REPORT OBJECTS can be filtered (its search box, or the type control set to other than "All"); a filtered list
  // hides objects, so such a state says nothing about the rule and is skipped (smoke run 2026-11-25).
  const box = d.querySelector(".reportObjectsContainer");
  const query = (box?.querySelector("input") as HTMLInputElement | null)?.value || "";
  const type = (box?.querySelector(".search-type")?.textContent || "All").trim();
  if (query !== "" || type !== "All") { t.skipped += 1; return []; }
  t.checked += 1;
  const nowMs = Date.now();
  t.entries = t.entries.map((e: any) => (ro.includes(e.name) ? e : { ...e, seenGone: true }));
  return t.entries
    .filter((e: any) => ro.includes(e.name) && (e.seenGone || nowMs - e.at > 10000))
    .map((e: any) => e.name + " " + (e.seenGone ? "back" : "stayed") + " (" + e.via + ")");
};
export const INV_GONE_STAYS_GONE = always(() => (goneBack.current ?? []).length === 0);

// A plain Wait is always on offer: a half-rendered editor (menu bar up, panels not yet) can leave every visible
// control blocked or disabled while neither busy nor notRendered holds, and an empty action set ends the run.
const keepWaiting = actions(() => ["Wait"]);
// Weights: D6's four, plus the feature controls (40), re-adds (10) and a rare reload (3), which opens a fresh editor
// instance from the unchanged saved copy (Save is blocked) and so restarts the removal cycle.
export const explore = weighted([
  [100, safeClicks],
  [40, inputs],
  [30, scroll],
  [60, waitOnce],
  [40, featureClicks],
  [10, objectDoubleClicks],
  [3, reload],
  [5, keepWaiting],
]).when(() => !onLoginPage.current && !busy.current);
// While the page is still blank after the start navigation there is nothing to click and waitOnce is spent, which
// ends the run with "no actions available" (run attempt 2026-11-25T02:40Z); wait until the editor or the
// consumption view has rendered.
const notRendered = extract((s) => !s.document.querySelector(".object-card-item-unit, .reportObjectsContainer, [data-feature-id=navbar-authoring-enter], [data-feature-id=report-authoring-toolbar-undo]"));
export const recoverFromError = actions(() => (errorDialog.current !== null ? ["Reload"] : []));
export const waitWhileBusy = actions(() => (busy.current || notRendered.current !== false ? ["Wait"] : []));
