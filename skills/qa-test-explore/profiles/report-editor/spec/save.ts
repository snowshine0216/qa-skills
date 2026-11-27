// The save fence in the page (X4, ADR 0061 decision 3): saveRules.ts over what the page shows. One extractor reads the
// save state per state (completion, the ids a fenced Save As created, INV_SAVE_ROUNDTRIP, whether the Save As editor
// or an overwrite question is up, and how to leave it); the custom action xplSaveAs is the only way Save As saves.
// Live facts (probe 2026-11-27, docs/plans/2026-11-27-qa-test-explore/probe-2026-11-27.md): the Save As editor is
// #mstr-save-as-report-editor .mstrmojo-SaveAsEditor (not role=dialog); name input .mstrmojo-SaveAsEditor-nameInput;
// "Save in" dropdown text = the folder's name; buttons in .mstrmojo-Editor-buttonBar; a #waitBox "Saving..." while it
// saves; after Save As the URL names the new object. UNVERIFIED: how a mojo checkbox shows "checked" (read below);
// the overwrite question's wording.
import { always } from "@antithesishq/bombadil";
import { actions, extract, getFingerprint, registerCustomAction, type Fingerprint } from "@antithesishq/bombadil/browser";
import { RUN_FOLDER, RUN_PREFIX, SAVE_ON } from "./config.ts";
import { centreOf, errorDialogs, roFiltered, roList, safely, textOf, type Pt } from "./page.ts";
import { freshSave, onFencedSaveAs, saveAsName, saveAsReady, saveStep, urlObjectId, type Save } from "./saveRules.ts";

const KEY = "__xplSave";
// The last completed save, for ask.ts (askRules onSaved): written here, read there.
export const SAVED_AT_KEY = "__xplSavedAt";
const read = (w: Window): Save => safely<Save>(freshSave(), () => ({ ...freshSave(), ...JSON.parse(w.sessionStorage.getItem(KEY) || "{}") }));
const write = (w: Window, s: Save) => safely(undefined, () => w.sessionStorage.setItem(KEY, JSON.stringify(s)));

const laidOut = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
const shown = (root: ParentNode, sel: string): HTMLElement[] => (Array.from(root.querySelectorAll(sel)) as HTMLElement[]).filter(laidOut);
const editorOf = (d: Document): HTMLElement | null => shown(d, "#mstr-save-as-report-editor .mstrmojo-SaveAsEditor")[0] || null;
const OVERWRITE = /(already exists|replace|overwrite)/i;
const overwriteOf = (d: Document): HTMLElement | null =>
  shown(d, ".mstrmojo-Editor, [role=dialog], [role=alertdialog]").find((e) => OVERWRITE.test(e.textContent || "")) || null;
const savingShown = (d: Document) => shown(d, "#waitBox, [class*=waitBox i]").some((e) => /saving/i.test(e.textContent || ""));
const unitsOf = (d: Document): string[] | null => (roFiltered(d) ? null : roList(d));
const buttonIn = (root: ParentNode, re: RegExp): HTMLElement | null =>
  shown(root, ".mstrmojo-WebButton, .mstrmojo-Button, button, [role=button]").find((e) => re.test(textOf(e))) || null;
const EXIT = /^(cancel|no|×)$/i;

type Exit = { fingerprint: Fingerprint; point: Pt };
const exitsOf = (w: Window, box: HTMLElement | null): Exit[] => {
  const b = box ? buttonIn(box, EXIT) : null;
  const p = b ? centreOf(w, b) : null;
  return b && p ? [{ fingerprint: getFingerprint(b), point: p }] : [];
};

export type SaveReading = { violation: string | null; urlId: string | null; created: string[]; modal: boolean; exits: Exit[] };
const NONE: SaveReading = { violation: null, urlId: null, created: [], modal: false, exits: [] };
export const saveReading = extract((s) => safely<SaveReading>(NONE, () => {
  const w = s.window as unknown as Window & { __xplSaveSeen?: boolean };
  const newPage = !w.__xplSaveSeen;
  w.__xplSaveSeen = true;
  const urlId = urlObjectId(w.location.pathname);
  const box = editorOf(s.document) || overwriteOf(s.document);
  const view = { now: Date.now(), newPage, saving: savingShown(s.document), error: errorDialogs(s.document).length > 0, urlId, units: unitsOf(s.document), modal: box !== null };
  const [next, violation] = saveStep(read(w), view);
  write(w, next);
  if (next.saving.completed) safely(undefined, () => w.sessionStorage.setItem(SAVED_AT_KEY, String(next.saving.completed?.at)));
  return { violation, urlId, created: next.track.created, modal: box !== null, exits: exitsOf(s.window, box) };
}));

// INV_SAVE_ROUNDTRIP: a saved copy reopened (Reload) shows the Report Objects it was saved with.
export const INV_SAVE_ROUNDTRIP = always(() => saveReading.current.violation === null);

// Reading the fenced Save As editor. The type cannot change: the fence offers no click inside the editor.
const folderShown = (ed: HTMLElement): string | null => {
  const label = Array.from(ed.querySelectorAll("*")).find((e) => e.children.length === 0 && /^save in:?$/i.test(textOf(e)));
  const row = label ? label.closest("tr") : null;
  const dd = row ? row.querySelector(".mstrmojo-DropDownButton-iconNode") : null;
  return dd ? textOf(dd) : null;
};
const checkedBox = (ed: HTMLElement, re: RegExp): boolean | null => {
  const box = (Array.from(ed.querySelectorAll(".mstrmojo-CheckBox")) as HTMLElement[]).find((b) => re.test(textOf(b)));
  if (!box) return null;
  const input = box.querySelector("input[type=checkbox]") as HTMLInputElement | null;
  if (input) return input.checked;
  return /\b(checked|selected|on)\b/i.test(String(box.getAttribute("class") || "")) || box.getAttribute("aria-checked") === "true";
};
const press = (w: Window, e: Element | null) => {
  if (!e) return;
  const g = w as unknown as typeof globalThis;
  ["pointerdown", "mousedown", "pointerup", "mouseup", "click"].forEach((type) => {
    const Ctor = type.startsWith("pointer") ? g.PointerEvent : g.MouseEvent;
    e.dispatchEvent(new Ctor(type, { bubbles: true, cancelable: true, composed: true, view: w, button: 0 }));
  });
};
const setName = (w: Window, ed: HTMLElement, name: string) => {
  const input = ed.querySelector("input.mstrmojo-SaveAsEditor-nameInput") as HTMLInputElement | null;
  if (!input) return false;
  input.focus();
  input.value = name;
  ["input", "change", "keyup"].forEach((t) => input.dispatchEvent(new (w as unknown as typeof globalThis).Event(t, { bubbles: true })));
  return input.value === name;
};

// The only Save As that saves: checks the editor, names the copy <prefix>_<n>, presses Save; else presses Cancel.
// A throw would end the run, so nothing is thrown.
export const fencedSaveAs = registerCustomAction<[string, string]>("xplSaveAs", async (document, window, prefix, folder) => {
  try {
    const ed = editorOf(document);
    if (!ed) return;
    const reading = { folderShown: folderShown(ed), runFolder: folder, certified: checkedBox(ed, /certified report/i), template: checkedBox(ed, /set as template/i), typeChanged: false };
    if (!saveAsReady(reading).ready) return press(window, buttonIn(ed, /^cancel$/i));
    const state = read(window);
    const track = onFencedSaveAs(state.track, Date.now(), urlObjectId(window.location.pathname));
    if (!setName(window, ed, saveAsName(prefix, track.count))) return press(window, buttonIn(ed, /^cancel$/i));
    write(window, { ...state, track });
    press(window, buttonIn(ed, /^save$/i));
  } catch {
    return;
  }
});

// While the Save As editor (or an overwrite question) is up: the fenced Save As, or its Cancel. Nothing else.
export const saveAsInRunFolder = actions(() =>
  (SAVE_ON && RUN_FOLDER !== "" && RUN_PREFIX !== "" && saveReading.current.modal ? [fencedSaveAs(RUN_PREFIX, RUN_FOLDER)] : []));
export const leaveSaveDialog = actions(() => (saveReading.current.modal ? saveReading.current.exits.map((e) => ({ Click: e })) : []));
