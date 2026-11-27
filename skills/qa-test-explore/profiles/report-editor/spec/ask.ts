// INV_ASK in the page (T3.3; BCIN-10868, BCIN-10888): askRules.ts over the request log (net.ts) and the save
// question (page.ts saveQuestions). State lives in sessionStorage so a Close that leaves the editor (to consumption or
// the Library home, an in-app route change or a new page) is still read on the next state. Capture-phase listeners
// record the title-bar Close (role=button "Close", y < 45, JUSTIFIED by R6 and the round-2 probe) and the clicks that
// make the change state unknown (Undo, Redo, Re-Execute, Re-Prompt).
import { always } from "@antithesishq/bombadil";
import { extract } from "@antithesishq/bombadil/browser";
import { askState, freshAsk, onClose, onSaved, onUncertain, type Ask, type Close } from "./askRules.ts";
import { SAVED_AT_KEY } from "./save.ts";
import { savedCleanViolation } from "./saveRules.ts";
import { netOf } from "./net.ts";
import { nameOf, onEdit, safely, saveQuestions } from "./page.ts";

const KEY = "__t33Ask";
const UNCERTAIN = /^(undo|redo|re-execute|re-prompt)$/i;
const read = (w: Window): Ask => safely<Ask>(freshAsk(), () => ({ ...freshAsk(), ...JSON.parse(w.sessionStorage.getItem(KEY) || "{}") }));
const write = (w: Window, a: Ask) => safely(undefined, () => w.sessionStorage.setItem(KEY, JSON.stringify(a)));

const titleClose = (el: HTMLElement): boolean => {
  const b = el.closest("[role=button], button");
  return b !== null && nameOf(b) === "Close" && b.getBoundingClientRect().top < 45;
};
const uncertainLabel = (el: HTMLElement): string | null => {
  const b = el.closest("[role=button], button, [data-feature-id]");
  const label = b ? nameOf(b) || (b.textContent || "").trim() : "";
  return UNCERTAIN.test(label) ? label : null;
};

const install = (d: Document, w: Window) => d.addEventListener("click", (ev) => {
  const el = ev.target as HTMLElement | null;
  if (!el || !onEdit(w) || typeof el.closest !== "function") return;
  if (titleClose(el)) return write(w, onClose(read(w), Date.now()));
  const label = uncertainLabel(el);
  if (label) write(w, onUncertain(read(w), label));
}, true);

// A save completed in this editor session (save.ts): nothing is unsaved any more (X4 save fence).
const withSave = (w: Window, a: Ask): Ask => {
  const at = Number(safely("", () => w.sessionStorage.getItem(SAVED_AT_KEY) || "")) || null;
  const fresh = at !== null && a.session !== null && at >= a.session && (a.savedAt === null || at > a.savedAt);
  return fresh && at !== null ? onSaved(a, at) : a;
};

export type AskReading = { violation: string | null; savedClean: string | null; changes: number; uncertain: string | null; close: Close | null };
export const askReading = extract((s) => safely<AskReading>({ violation: null, savedClean: null, changes: 0, uncertain: null, close: null }, () => {
  const w = s.window as unknown as Window & { __t33AskInstalled?: boolean };
  const newPage = !w.__t33AskInstalled;
  if (newPage) { install(s.document, s.window); w.__t33AskInstalled = true; }
  const view = { now: Date.now(), onEdit: onEdit(s.window), saveDialog: saveQuestions(s.document).length > 0, newPage, requests: netOf(s.window).requests };
  const before = withSave(s.window, read(s.window));
  const savedClean = savedCleanViolation(before.close, view.saveDialog);
  const [next, violation] = askState(before, view);
  write(s.window, next);
  return { violation, savedClean, changes: next.changeIds.length, uncertain: next.uncertain, close: next.close };
}));

// INV_ASK (model: an unsaved change makes Close ask the save question). Needs CLOSE_DONT_SAVE (the Close itself).
export const INV_ASK = always(() => askReading.current.violation === null);
// INV_SAVED_CLEAN (X4): right after a completed save with no change since, Close asks nothing.
export const INV_SAVED_CLEAN = always(() => askReading.current.savedClean === null);
