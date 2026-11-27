// D6 safety rules as R6 left them (r6-pbt/spec.ts), plus the two T3.2 allowances behind CLOSE_DONT_SAVE.
// Everything the default click generator offers goes through safeClicks; the feature actions (targets.ts) are an
// explicit allowlist of controls and never offer a blocked one.
import { clicks } from "@antithesishq/bombadil/browser/defaults/actions";
import { isAction } from "@antithesishq/bombadil/actions";
import { extract, getFingerprint, type ActionTemplate, type Fingerprint } from "@antithesishq/bombadil/browser";
import { ABLE_TO_FAIL, CLOSE_DONT_SAVE, RUN_COPIES, SAVE_ON, STUCK_SECONDS } from "./config.ts";
import { okState } from "./errorOk.ts";
import { errorOkAllowed } from "./okRules.ts";
import { centreOf, errorDialogs, safely, saveQuestions, shownEls, spinning, SPINNING, type Pt } from "./page.ts";
import { saveReading } from "./save.ts";
import { saveAllowed } from "./saveRules.ts";

export const onLoginPage = extract((s) => s.window.location.pathname.includes("/auth/"));

// INV_ERR (D6): a visible dialog naming a server or engine error. JUSTIFIED (D6, R6: 9 onsets).
export const errorDialog = extract((s) => safely<string | null>(null, () => {
  const hit = errorDialogs(s.document).map((n) => n.innerText || "")[0];
  return hit ? hit.slice(0, 300) : null;
}));

// INV_LOAD (D6): a spinning indicator is visible. JUSTIFIED (D6 fix for the static prompt icon-spinner).
export const loading = extract((s) => safely(false, () => spinning(s.document)));

// D6: Cancel or Close on a report's first prompt returns to Library (outside --allow-url). JUSTIFIED (D6).
export const promptOpen = extract((s) => safely(false, () => shownEls(s.document, ".mstrPromptEditor, [class*=PromptEditor]").length > 0));

// The save question (base sources S19; probes P2 and P3 saw "Do you want to save your report?" with Don't Save,
// Save and Cancel). Text and markup JUSTIFIED (page.ts saveQuestions, round-2 probe).
export const saveDialog = extract((s) => safely(false, () => saveQuestions(s.document).length > 0));

// Busy (D6 + R6): a spinner, the execution overlay ("Cancel" / "Run in Background"), or a progress toast. The first
// live run (2026-11-25 08:25Z, grid, F4) had it true in 1,442 of 2,161 states, and every stretch was a real load:
// "Loading Data..." after the removals (11 s), and Edit Drill Map > Browse stuck on "Loading..." (35 s, until the
// error dialog). So the selectors stay; the stuck case gets an escape (stuck below) and the trap is blocked.
export const busyNow = (d: Document): boolean => {
  const executing = shownEls(d, "[data-feature-id=content-execution-cancel], button, [role=button]")
    .some((n) => n.matches("[data-feature-id=content-execution-cancel]") || /^run in background$/i.test((n.innerText || "").trim()));
  const toast = shownEls(d, ".ant-message, .ant-notification, [role=status], [role=alert], [class*=toast i]")
    .some((n) => /(loading|canceling|cancelling|processing|executing|please wait)/i.test(n.innerText || ""));
  return executing || toast || shownEls(d, SPINNING).length > 0;
};
export const busy = extract((s) => safely(false, () => busyNow(s.document)));

// Stuck: busy without a break for `seconds`; past STUCK_SECONDS, the shown "Cancel" buttons (a dialog's, or the
// "Loading Data..." notification's; JUSTIFIED by the 08:25Z screenshots) are offered as a way out (spec.ts
// escapeStuck). Never while a prompt is open: a prompt's Cancel leaves the boundary (D6).
export type Stuck = { seconds: number; cancels: { fingerprint: Fingerprint; point: Pt }[] };
const cancelButtons = (d: Document, w: Window) => shownEls(d, "button, [role=button]")
  .filter((e) => /^cancel$/i.test((e.innerText || "").trim()))
  .flatMap((e) => { const p = centreOf(w, e); return p ? [{ fingerprint: getFingerprint(e), point: p }] : []; });
export const stuck = extract((s) => safely<Stuck>({ seconds: 0, cancels: [] }, () => {
  const w = s.window as unknown as { __t32BusySince?: number | null };
  const now = Date.now();
  const since = busyNow(s.document) ? (w.__t32BusySince ?? now) : null;
  w.__t32BusySince = since;
  const seconds = since === null ? 0 : Math.round((now - since) / 1000);
  return { seconds, cancels: seconds >= STUCK_SECONDS ? cancelButtons(s.document, s.window) : [] };
}));

// R6: until the editor or the consumption view renders there is nothing safe to do. JUSTIFIED (R6 markers).
export const notRendered = extract((s) => safely(true, () => !s.document.querySelector(
  ".object-card-item-unit, .reportObjectsContainer, [data-feature-id=navbar-authoring-enter], [data-feature-id=report-authoring-toolbar-undo]")));

// Destructive or session-ending controls are never clicked (D6 list + R6 additions). "Remove All" / "Remove" /
// "Clear" are allowed: a removal is a working-instance edit that only Save commits (Q4), and Save stays blocked.
const BLOCK = /(delete|remove|share|save|duplicate|add to library|log ?out|sign ?out|subscri|export|send|email|account|preferences|reset|clear|microstrategy tutorial|my reports|favorite|run in background|library home|new report|datamart|bookmark|help)/i;
const ALLOW = /^\s*(remove all|remove|clear|clear all)\s*$/i;
const DONT_SAVE = /^\s*don['’]?t save\s*$/i;
const PROMPT_EXIT = /(cancel|close)/i;
// A known trap, blocked in every mode: Edit Drill Map > Browse sticks on "Loading..." and ends in "An unknown error
// has occurred" ("Expected drag drop context"). D6 lead, 5 of R6's 9 INV_ERR onsets, and both onsets of the 08:25Z
// run (i 903-904, 1981-1988); it costs 35 s or more of a run and adds nothing about this feature.
const KNOWN_TRAP = /^\s*edit drill map\s*$/i;
// ABLE_TO_FAIL only: default clicks that reset the removal tracker (an enabled Undo/Redo, any "Add"), and noise that
// only reloads data (Re-Execute, Re-Prompt, Pause/Resume Data Retrieval) and eats the 90 s.
const RESETS_TRACKER = /^\s*(undo|redo|add\b.*|re-execute|re-prompt|pause data retrieval|resume data retrieval)\s*$/i;

const label = (f: Fingerprint) => [f.textContent, f.accessibleName, f.id, f.testId, f.nameAttr].filter(Boolean).join(" ");
const texts = (f: Fingerprint) => [f.textContent || "", f.accessibleName || ""];
const allowed = (f: Fingerprint) => texts(f).some((t) => ALLOW.test(t));
// "Don't Save" is the one "save" ever clicked: only while the save question is up, and only with CLOSE_DONT_SAVE.
export const dontSaveAllowed = (f: Fingerprint) => CLOSE_DONT_SAVE && saveDialog.current && texts(f).some((t) => DONT_SAVE.test(t));
// An error dialog's OK (owner decision a, 2026-11-26): allowed while the page stays inside the boundary (T3.6: it
// stayed on /edit); blocked for the session-timeout dialog and after an earlier OK that left (R6: Library home).
// okRules.ts decides; errorOk.ts records the presses. Blocked, the recovery is Reload (spec.ts recoverFromError).
export const okAllowed = () => errorOkAllowed(errorDialog.current, okState.current.presses).allow;
// X4 save fence (SAVE_ON only): "Save" and "Save As" on a run copy or an object a fenced Save As created. "Save and
// View", "Save Template As" and every other save control stay blocked. While the Save As editor or an overwrite
// question is up, no default click at all (save.ts offers the fenced Save As and Cancel instead).
const SAVE = /^\s*save( as(\.\.\.|…)?)?\s*$/i;
export const saveClickAllowed = (f: Fingerprint) => SAVE_ON && texts(f).some((t) => SAVE.test(t))
  && saveAllowed({ urlId: saveReading.current.urlId, copies: RUN_COPIES, created: saveReading.current.created }).allow;
const inSaveModal = () => saveReading.current.modal;
const errorOk = (f: Fingerprint) => errorDialog.current !== null && /^ok$/i.test((f.textContent || f.accessibleName || "").trim()) && !okAllowed();
const blocked = (f: Fingerprint) =>
  (BLOCK.test(label(f)) && !allowed(f) && !dontSaveAllowed(f) && !saveClickAllowed(f)) || inSaveModal()
  || (promptOpen.current && PROMPT_EXIT.test(label(f))) || errorOk(f)
  || texts(f).some((t) => KNOWN_TRAP.test(t));

type Click = { fingerprint: Fingerprint; point: { x: unknown; y: unknown } };
const nearTop = (c: Click) => typeof c.point.y === "number" && c.point.y < 45;
const named = (c: Click, re: RegExp) => re.test(c.fingerprint.accessibleName || "");
// The editor's title-bar Close (div, y < 45; R6 trace: role=button "Close" at y 19.5, JUSTIFIED) goes to the app
// home after a direct /edit start: blocked unless CLOSE_DONT_SAVE. Dialog Close buttons (y > 45) stay clickable.
const titleClose = (c: Click) => !CLOSE_DONT_SAVE && named(c, /^close$/i) && nearTop(c);
// Consumption's Edit dropped the /app/config/<app> prefix (R6, 3 of 3): outside the boundary. JUSTIFIED (R6).
const consumptionEdit = (c: Click) => named(c, /^edit$/i) && nearTop(c);

// Areas default clicks never land in. R6: REPORT OBJECTS' search box and type control (typed text or a type filter
// hides objects). ABLE_TO_FAIL also: the whole ALL OBJECTS panel. In run t32-grid-F4-r4 every one of its 27 tracker
// resets followed a click there (rows show a hover "Add"; a press there adds the object, which resets the tracker).
const NO_CLICK = ".reportObjectsContainer input, .reportObjectsContainer .search-type" + (ABLE_TO_FAIL ? ", .objectBrowserContainer" : "");
const noClickBoxes = extract((s) => safely<{ l: number; t: number; r: number; b: number }[]>([], () =>
  Array.from(s.document.querySelectorAll(NO_CLICK))
    .map((e) => e.getBoundingClientRect()).map((r) => ({ l: r.left - 2, t: r.top - 2, r: r.right + 2, b: r.bottom + 2 }))));
const inNoClickBox = (c: Click) => {
  const { x, y } = c.point;
  return typeof x === "number" && typeof y === "number" && noClickBoxes.current.some((b) => x >= b.l && x <= b.r && y >= b.t && y <= b.b);
};
const resetsTracker = (c: Click) => ABLE_TO_FAIL && texts(c.fingerprint).some((t) => RESETS_TRACKER.test(t));

const unsafe = (c: Click) => blocked(c.fingerprint) || titleClose(c) || consumptionEdit(c) || inNoClickBox(c) || resetsTracker(c);
export const safeClicks = clicks.filter((a: ActionTemplate) => !(isAction(a, "Click") && unsafe(a.Click)));
// Feature actions (spec.ts) pass the same rules, judged on the element actually on top at the click point: a hover
// click lands on whatever covers the control, so a menu item such as "Save" over a chip "x" must stay unclickable
// (review 2026-11-25). targets.ts records that element as `top`.
export const safeTarget = (t: { top: Fingerprint; point: Pt }) => !unsafe({ fingerprint: t.top, point: t.point });
