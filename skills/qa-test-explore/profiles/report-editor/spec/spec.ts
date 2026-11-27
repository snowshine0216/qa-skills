// T3.2 "Reachable feature controls" (integration-plan.md): the R6 pilot spec (r6-pbt/spec.ts, left as it was) made
// able to reach the BCIN-6386 controls, with the model rules and product oracles as properties. Not yet run live:
// the live able-to-fail waits for the dedicated account (T3.5). Run with run.sh; check offline with check.sh.
// Modules: config.ts (run switches), safety.ts (D6/R6 safety rules), page.ts (in-page DOM readers), tracker.ts
// (removal tracker), targets.ts (feature controls), synthetic.ts (in-page custom action), oracles.ts.
// Changes from R6:
// - Chip "x" and EDITOR ⋮: a hover click first, then the control once it is on top (targets.ts says why), plus an
//   in-page synthetic hover-then-click fallback (synthetic.ts). Bombadil 0.8.0 has no hover or mouse-move action.
// - New actions: Remove All, drag a chip out to REPORT OBJECTS (MouseDrag), Pause/Resume Data Retrieval, Undo/Redo,
//   add back (double-click a row naming a removed object), Close -> Don't Save (CLOSE_DONT_SAVE only), bursts.
// - Feature fingerprints come from getFingerprint (R6's hand-made ones used snake_case keys Bombadil dropped).
// - Weights make feature actions common; ABLE_TO_FAIL switches to grid-mode weights. D6 safety rules unchanged.
export {
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
  noConsoleErrors,
} from "@antithesishq/bombadil/browser/defaults/properties";
import { always, eventually, now } from "@antithesishq/bombadil";
import type { ActionGenerator } from "@antithesishq/bombadil/actions";
import { actions, extract, weighted, type ActionTemplate } from "@antithesishq/bombadil/browser";
import { inputs, reload, scroll, waitOnce } from "@antithesishq/bombadil/browser/defaults/actions";
import * as C from "./config.ts";
import { busy, errorDialog, loading, notRendered, okAllowed, onLoginPage, promptOpen, safeClicks, safeTarget, saveDialog, stuck } from "./safety.ts";
import { okState } from "./errorOk.ts";
import { tracker } from "./tracker.ts";
import { burst, featureTargets, type Kind, type Target } from "./targets.ts";
import { syntheticBursts, syntheticHover, syntheticX } from "./synthetic.ts";
import { gridNotInReport, panelsGone, staleGrid } from "./oracles.ts";
// T3.4: the modelObs snapshot per state, behind config.ts MODEL_OBS (modelObs.ts).
export { OBS_recorded } from "./modelObs.ts";
// Round 2 (2026-11-26): INV_ASK (ask.ts) and CLICK_DROPPED (dropped.ts); the network seams (net.ts).
export { INV_ASK, INV_SAVED_CLEAN } from "./ask.ts";
// X4 save fence (SAVE_ON): INV_SAVE_ROUNDTRIP, the fenced Save As and the way out of the Save As editor (save.ts).
export { INV_SAVE_ROUNDTRIP, leaveSaveDialog, saveAsInRunFolder } from "./save.ts";
import { saveReading } from "./save.ts";
export { CLICK_DROPPED } from "./dropped.ts";
import { netState, seamFail, seamSlow } from "./net.ts";

// Holds, or stops failing within `seconds` (R6's INV_LOAD form).
const settles = (ok: () => boolean, seconds: number) => always(now(() => !ok()).implies(eventually(ok).within(seconds, "seconds")));

// Model rules (output/qa-test-plan/BCIN-6386-formal/model/XButtonRemoveOnBase.tla).
// INV_GONE_STAYS_GONE (model: screen ∈ {author, consume} ⇒ ext.gone ∩ R(wVer) = {}), browser form as R6: within one
// editor session an object removed by a chip "x", by Remove All or by "x" on Metric Names is not in REPORT OBJECTS
// until it is added back. Leaving the editor, a reload, Undo/Redo, an add or a drop starts over (Q4).
export const INV_GONE_STAYS_GONE = always(() => tracker.current.gone.length === 0);
// INV_RFR_RESETS_UNDO (model: kind[wVer] = "feature" ∧ rfr ⇒ undoS = ⟨⟩; C2, AC4b): right after a removal from the
// report, once the grid shows it, Undo is disabled (tracker.ts undoCheck; the disabled look is UNVERIFIED). Until
// that reading is taken, exploration holds (waitForUndo below; X9a).
export const INV_RFR_RESETS_UNDO = always(() => tracker.current.undoArmed.length === 0);
// INV_GRID_IN_REPORT (model: G(wVer) ⊆ R(wVer)): every grid chip is in REPORT OBJECTS (oracles.ts).
export const INV_GRID_IN_REPORT = settles(() => gridNotInReport.current.length === 0, C.GRID_IN_REPORT_SECONDS);

// Product oracles (no model rule; a violation is a lead for triage).
// Stale grid: grid chips and grid column headers disagree for longer than STALE_GRID_SECONDS (oracles.ts).
export const INV_STALE_GRID = settles(() => staleGrid.current.length === 0, C.STALE_GRID_SECONDS);
// Panels vanish: the editor's panels all disappear and stay gone (oracles.ts).
export const INV_PANELS_STAY = settles(() => !panelsGone.current, C.PANELS_SECONDS);
// Spinner never clears (D6 INV_LOAD, R6).
export const INV_LOAD_spinnerClears = settles(() => !loading.current, C.SPINNER_SECONDS);
// Server error dialog (D6 INV_ERR, R6).
export const INV_ERR_noServerErrorDialog = always(() => errorDialog.current === null);
// Run guards (D6): losing the session or a busy page that never settles is a run problem, not a product finding.
export const INV_SESSION_kept = always(() => !onLoginPage.current);
export const INV_BUSY_clears = settles(() => !busy.current, C.BUSY_SECONDS);

// Feature actions, built in the verifier from the featureTargets snapshot.
// Every feature target passes the D6 rules on the element on top at its point (safety.ts safeTarget).
const of = (kind: Kind, ready: boolean | null = true) =>
  featureTargets.current.filter((t) => t.kind === kind && (ready === null || t.ready === ready) && safeTarget(t));
const click = (t: Target): ActionTemplate => ({ Click: { fingerprint: t.fingerprint, point: t.point } });
const clicksOn = (kind: Kind, ready: boolean | null = true) => actions(() => of(kind, ready).map(click));
const buttonsNamed = (names: string[]) => actions(() => of("button", null).filter((t) => names.includes(t.name)).map(click));
const doubleClicksOn = (kind: Kind) => actions(() => of(kind).map((t) => ({ DoubleClick: { fingerprint: t.fingerprint, point: t.point } })));
const dragOut = actions(() => of("drag").flatMap((t) => (t.to ? [{ MouseDrag: { from: t.point, to: t.to, steps: 10, delayMillis: 20 } }] : [])));
const onlyIf = (on: () => boolean, g: ActionGenerator<ActionTemplate>) => g.when(on);
// A plain Wait is always on offer (R6): a half-rendered editor can leave every control blocked.
const keepWaiting = actions(() => ["Wait"]);

const GENERATORS = {
  clicks: safeClicks, inputs, scroll, waitOnce, reload, keepWaiting,
  xHover: clicksOn("x", false), chipHover: syntheticHover, xReady: clicksOn("x"), syntheticX, bursts: syntheticBursts,
  menuHover: clicksOn("menu", false), menuReady: clicksOn("menu"),
  removeAllHover: clicksOn("removeAll", false), removeAll: clicksOn("removeAll"),
  dragOut, retrieval: buttonsNamed(["Pause Data Retrieval", "Resume Data Retrieval"]), undoRedo: buttonsNamed(["Undo", "Redo"]),
  addWanted: doubleClicksOn("addWanted"), add: doubleClicksOn("add"), folder: doubleClicksOn("folder"),
  seamFail, seamSlow,
  close: onlyIf(() => C.CLOSE_DONT_SAVE, clicksOn("close", null)),
  dontSave: onlyIf(() => C.CLOSE_DONT_SAVE && saveDialog.current, clicksOn("dontSave", null)),
};
type Weights = { [K in keyof typeof GENERATORS]: number };
// Report mode: the D6 four turned down, feature actions common. A "ready" control (right after its hover click) and
// the save question's Don't Save are taken most of the time they are offered.
const REPORT_MODE: Weights = {
  clicks: 60, inputs: 10, scroll: 15, waitOnce: 30, reload: 2, keepWaiting: 5,
  xHover: 60, chipHover: 40, xReady: 250, syntheticX: 20, bursts: 12, menuHover: 15, menuReady: 60, removeAllHover: 30, removeAll: 150,
  dragOut: 15, retrieval: 25, undoRedo: 30, addWanted: 60, add: 15, folder: 8, seamFail: 12, seamSlow: 12, close: 3, dontSave: 150,
};
// Grid-mode able-to-fail: only "x" removals and neutral actions; nothing that resets the tracker.
const GRID_ABLE_TO_FAIL: Weights = {
  ...REPORT_MODE, inputs: 0, reload: 0, menuHover: 0, menuReady: 0, removeAllHover: 0, removeAll: 0, dragOut: 0,
  retrieval: 0, undoRedo: 0, addWanted: 0, add: 0, folder: 0, seamFail: 0, seamSlow: 0, close: 0, dontSave: 0,
  clicks: 40, xHover: 120, chipHover: 80, xReady: 400, syntheticX: 60, bursts: 20,
};
// The catalog's action names (fixtures/catalog.json bombadil.actions) and the feature generators behind each.
// With a FOCUS, feature generators outside it get weight 0; the generic D6 actions keep theirs.
const FOCUS_GROUPS: { [name: string]: (keyof typeof GENERATORS)[] } = {
  chipX: ["xHover", "chipHover", "xReady", "syntheticX"], undoRedo: ["undoRedo"], addBack: ["addWanted", "add", "folder"],
  removeAll: ["menuHover", "menuReady", "removeAllHover", "removeAll"], closeDontSave: ["close", "dontSave"],
  dragOut: ["dragOut"], rapidBurst: ["bursts"], pauseResume: ["retrieval"],
  failTemplateUpdate: ["seamFail"], slowTemplateUpdate: ["seamSlow"],
};
const GENERIC: (keyof typeof GENERATORS)[] = ["clicks", "inputs", "scroll", "waitOnce", "reload", "keepWaiting"];
const focused = (w: Weights): Weights => {
  if (C.FOCUS.length === 0) return w;
  const keep = new Set([...GENERIC, ...C.FOCUS.flatMap((name) => FOCUS_GROUPS[name] ?? [])]);
  return Object.fromEntries(Object.entries(w).map(([k, v]) => [k, keep.has(k as keyof typeof GENERATORS) ? v : 0])) as Weights;
};
// Loop B overrides (config.ts TUNING) apply to known report-mode generators only; grid mode stays as it is.
const tuned = (w: Weights): Weights => ({ ...w, ...Object.fromEntries(Object.entries(C.TUNING).filter(([k, v]) => k in w && Number.isFinite(v) && v >= 0)) });
const W = focused(C.ABLE_TO_FAIL ? GRID_ABLE_TO_FAIL : tuned(REPORT_MODE));
const branches = (Object.keys(GENERATORS) as (keyof typeof GENERATORS)[])
  .filter((k) => W[k] > 0).map((k): [number, ActionGenerator<ActionTemplate>] => [W[k], GENERATORS[k]]);
// After an error dialog's OK, nothing but Wait while INV_PANELS_STAY is read (recoverFromError; config.ts OK_*).
const reading = () => {
  const o = okState.current;
  return o.phase === "reading" && (panelsGone.current || (o.sinceMs !== null && o.sinceMs < C.OK_GRACE_MS));
};
export const explore = weighted(branches).when(() => !onLoginPage.current && !busy.current && !reading() && !atHome.current && !saveReading.current.modal && !tracker.current.undoHold);
// A removal's Undo reading is pending: only Wait (and burstRepeat), for at most config.ts UNDO_HOLD_MS (undoRules.ts).
// X9 attempt 1: a panel tab, Switch to SQL View or Page-by click came 37-400 ms after each "x" and dropped the reading.
export const waitForUndo = actions(() => (tracker.current.undoHold && !onLoginPage.current ? ["Wait"] : []));

// Real-input bursts (BCIN-10935): right after a ready "x", Undo, Redo, Pause/Resume or Remove All click, the same
// click again, up to BURST_MAX in a row. Exported on its own so busy does not gate it: Bombadil weighs every
// exported generator equally (verifier.rs, v0.8.0), so a burst goes on with even odds, often while the first
// click's update is still pending. ABLE_TO_FAIL repeats only "x".
export const burstRepeat = actions(() => {
  const b = burst.current;
  const quiet = !onLoginPage.current && errorDialog.current === null && !saveDialog.current && !reading();
  const kindOk = !C.ABLE_TO_FAIL || b.kind === "x";
  const safe = b.click !== null && b.top !== null && safeTarget({ top: b.top, point: b.click.point });
  return quiet && kindOk && safe && b.click !== null && b.n < C.BURST_MAX ? [{ Click: b.click }] : [];
});
// An error dialog: press its OK when okRules.ts allows it (owner decision a), else Reload (R6: that OK left the
// boundary). After an OK: only Wait for OK_READING_MS (INV_PANELS_STAY is read), then Reload if the panels are
// still gone or a dialog is still up. Wait while busy or not rendered.
const okClick = (): ActionTemplate[] => {
  const t = okState.current.target;
  return t && okAllowed() ? [{ Click: t }] : [];
};
export const recoverFromError = actions((): ActionTemplate[] => {
  if (reading()) return ["Wait"];
  const broken = errorDialog.current !== null || (okState.current.phase === "done" && panelsGone.current);
  if (!broken) return [];
  const ok = errorDialog.current !== null ? okClick() : [];
  return ok.length ? ok : ["Reload"];
});
// CLOSE_DONT_SAVE after a direct /edit start: Don't Save lands on the Library home (/app, round-2 probe), which
// run.sh puts inside the boundary (exact path only). There, only Back is offered: it reopens the editor (probe).
const atHome = extract((s) => /\/app\/?$/.test(s.window.location.pathname));
export const backFromHome = actions(() => (atHome.current ? ["Back"] : []));
// Holds in every state; it makes Bombadil record the seam snapshot (net.ts netState) in every state.
export const SEAMS_recorded = always(() => netState.current === undefined || typeof netState.current === "object");
export const waitWhileBusy = actions(() => (busy.current || notRendered.current !== false ? ["Wait"] : []));
// Busy for STUCK_SECONDS without a break: Escape (code 27) or a shown Cancel, never while a prompt is open (D6).
// Without it the 08:25Z run waited 35 s in a stuck dialog until an error dialog and a Reload ended the session.
export const escapeStuck = actions(() => {
  const s = stuck.current;
  if (s.seconds < C.STUCK_SECONDS || promptOpen.current) return [];
  return [{ PressKey: { code: 27 } }, ...s.cancels.map((c) => ({ Click: c }))];
});
