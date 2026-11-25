// D6 safety rules as R6 left them (r6-pbt/spec.ts), plus the two T3.2 allowances behind CLOSE_DONT_SAVE.
// Everything the default click generator offers goes through safeClicks; the feature actions (targets.ts) are an
// explicit allowlist of controls and never offer a blocked one.
import { clicks } from "@antithesishq/bombadil/browser/defaults/actions";
import { isAction } from "@antithesishq/bombadil/actions";
import { extract, type ActionTemplate, type Fingerprint } from "@antithesishq/bombadil/browser";
import { ABLE_TO_FAIL, CLOSE_DONT_SAVE } from "./config.ts";
import { safely, shownEls, spinning, SPINNING } from "./page.ts";

export const onLoginPage = extract((s) => s.window.location.pathname.includes("/auth/"));

// INV_ERR (D6): a visible dialog naming a server or engine error. JUSTIFIED (D6, R6: 9 onsets).
export const errorDialog = extract((s) => safely<string | null>(null, () => {
  const dialogs = shownEls(s.document, "[role=dialog], [role=alertdialog], .ant-modal, .mstrd-ErrorBox, .mstrd-ErrorDialog");
  const hit = dialogs.map((n) => n.innerText || "").find((t) => /(error|failed|exception|iServerCode|-21\d{8})/i.test(t));
  return hit ? hit.slice(0, 300) : null;
}));

// INV_LOAD (D6): a spinning indicator is visible. JUSTIFIED (D6 fix for the static prompt icon-spinner).
export const loading = extract((s) => safely(false, () => spinning(s.document)));

// D6: Cancel or Close on a report's first prompt returns to Library (outside --allow-url). JUSTIFIED (D6).
export const promptOpen = extract((s) => safely(false, () => shownEls(s.document, ".mstrPromptEditor, [class*=PromptEditor]").length > 0));

// The save question (base sources S19; probes P2 and P3 saw "Do you want to save your report?" with Don't Save,
// Save and Cancel). The text is JUSTIFIED by those probes; the dialog markup is UNVERIFIED (observe-dom TODO(ask)).
export const saveDialog = extract((s) => safely(false, () =>
  shownEls(s.document, "[role=dialog], [role=alertdialog], .ant-modal").some((n) => /do you want to save/i.test(n.innerText || ""))));

// Busy (D6 + R6): a spinner, the execution overlay ("Cancel" / "Run in Background"), or a progress toast.
export const busy = extract((s) => safely(false, () => {
  const d = s.document;
  const executing = shownEls(d, "[data-feature-id=content-execution-cancel], button, [role=button]")
    .some((n) => n.matches("[data-feature-id=content-execution-cancel]") || /^run in background$/i.test((n.innerText || "").trim()));
  const toast = shownEls(d, ".ant-message, .ant-notification, [role=status], [role=alert], [class*=toast i]")
    .some((n) => /(loading|canceling|cancelling|processing|executing|please wait)/i.test(n.innerText || ""));
  return executing || toast || shownEls(d, SPINNING).length > 0;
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
// ABLE_TO_FAIL only: default clicks that reset the removal tracker (an enabled Undo/Redo, an "Add").
const RESETS_TRACKER = /^\s*(undo|redo|add)\s*$/i;

const label = (f: Fingerprint) => [f.textContent, f.accessibleName, f.id, f.testId, f.nameAttr].filter(Boolean).join(" ");
const texts = (f: Fingerprint) => [f.textContent || "", f.accessibleName || ""];
const allowed = (f: Fingerprint) => texts(f).some((t) => ALLOW.test(t));
// "Don't Save" is the one "save" ever clicked: only while the save question is up, and only with CLOSE_DONT_SAVE.
export const dontSaveAllowed = (f: Fingerprint) => CLOSE_DONT_SAVE && saveDialog.current && texts(f).some((t) => DONT_SAVE.test(t));
// While a server-error dialog is up its OK goes to the Library home (outside the boundary): block it, and recover
// with Reload instead (spec.ts recoverFromError). The INV_ERR violation still counts.
const errorOk = (f: Fingerprint) => errorDialog.current !== null && /^ok$/i.test((f.textContent || f.accessibleName || "").trim());
const blocked = (f: Fingerprint) =>
  (BLOCK.test(label(f)) && !allowed(f) && !dontSaveAllowed(f)) || (promptOpen.current && PROMPT_EXIT.test(label(f))) || errorOk(f);

type Click = { fingerprint: Fingerprint; point: { x: unknown; y: unknown } };
const nearTop = (c: Click) => typeof c.point.y === "number" && c.point.y < 45;
const named = (c: Click, re: RegExp) => re.test(c.fingerprint.accessibleName || "");
// The editor's title-bar Close (div, y < 45; R6 trace: role=button "Close" at y 19.5, JUSTIFIED) goes to the app
// home after a direct /edit start: blocked unless CLOSE_DONT_SAVE. Dialog Close buttons (y > 45) stay clickable.
const titleClose = (c: Click) => !CLOSE_DONT_SAVE && named(c, /^close$/i) && nearTop(c);
// Consumption's Edit dropped the /app/config/<app> prefix (R6, 3 of 3): outside the boundary. JUSTIFIED (R6).
const consumptionEdit = (c: Click) => named(c, /^edit$/i) && nearTop(c);

// R6: REPORT OBJECTS' search box and type control stay out of reach (typed text or a type filter hides objects).
const roFilterBoxes = extract((s) => safely<{ l: number; t: number; r: number; b: number }[]>([], () =>
  Array.from(s.document.querySelectorAll(".reportObjectsContainer input, .reportObjectsContainer .search-type"))
    .map((e) => e.getBoundingClientRect()).map((r) => ({ l: r.left - 2, t: r.top - 2, r: r.right + 2, b: r.bottom + 2 }))));
const inRoFilter = (c: Click) => {
  const { x, y } = c.point;
  return typeof x === "number" && typeof y === "number" && roFilterBoxes.current.some((b) => x >= b.l && x <= b.r && y >= b.t && y <= b.b);
};
const resetsTracker = (c: Click) => ABLE_TO_FAIL && texts(c.fingerprint).some((t) => RESETS_TRACKER.test(t));

const unsafe = (c: Click) => blocked(c.fingerprint) || titleClose(c) || consumptionEdit(c) || inRoFilter(c) || resetsTracker(c);
export const safeClicks = clicks.filter((a: ActionTemplate) => !(isAction(a, "Click") && unsafe(a.Click)));
