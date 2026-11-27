// Run switches for the T3.2 spec. A Bombadil spec cannot read the process environment, so run.sh (through
// variant.sh) rewrites the two marked lines in its run copy. The committed values are the report-mode defaults.

// ABLE_TO_FAIL: true for the grid-mode able-to-fail run (the default application, where "x" removes from the grid
// only: the object stays in Report Objects and Undo is armed, so INV_GONE_STAYS_GONE and INV_RFR_RESETS_UNDO must
// break). It drops every action that resets the removal tracker (Undo/Redo, add, Remove All, drag-out, reload,
// Close) and makes the chip "x" the most common action.
export const ABLE_TO_FAIL = false;

// CLOSE_DONT_SAVE: true lets the explorer click the editor's title-bar Close and then "Don't Save" in the "Do you
// want to save your report?" dialog (Save and Save As stay blocked). Off by default: after a direct /edit start,
// Close and Don't Save land on the Library home (base probe P3), outside --allow-url, which ends the run. Turn it on
// only when the run enters through consumption -> Edit inside the boundary, where Don't Save returns to
// consumption (P3).
// Round 2 (2026-11-26 probe): under the report-mode application consumption's Edit drops /app/config/<app> and the
// editor is then in grid mode (Region stayed in Report Objects), so report mode needs the direct /edit start. With
// CLOSE_DONT_SAVE there, run.sh adds the exact Library home path (/app) to the boundary, and spec.ts offers only
// Back on it, which reopens the editor.
export const CLOSE_DONT_SAVE = false;

// MODEL_OBS: true records a "modelObs" snapshot per state (modelObs.ts: observe-dom.js, the formal-observed/v1
// fields), for trace validation with check-trace.mjs (T3.4). Off by default: it reads the DOM once more per state.
export const MODEL_OBS = false;

// FOCUS: the catalog's action focus (fixtures/catalog.json bombadil.actions). Empty: every feature action. Otherwise
// only the feature generators of the named groups (spec.ts FOCUS_GROUPS); the D6 generic actions always stay.
// run.sh refuses a name with no generator (createBlankReport has none; failTemplateUpdate and slowTemplateUpdate are
// the round-2 network seams, net.ts).
export const FOCUS: string[] = [];

// X4 save fence (qa-test-explore, ADR 0061 decision 3). SAVE_ON false keeps the pilot's "never Save". With SAVE_ON:
// Save on a run copy (RUN_COPIES, or an object a fenced Save As created), and a fenced Save As (save.ts
// saveAsInRunFolder) only into RUN_FOLDER, named RUN_PREFIX_<n>. variant.sh rewrites these four lines in the run copy.
export const SAVE_ON = false;
export const RUN_COPIES: string[] = [];
export const RUN_FOLDER = "";
export const RUN_PREFIX = "";
// Loop B (qa-test-explore tuning.json): weight overrides for the report-mode generators (spec.ts REPORT_MODE), each
// inside the bounds of scripts/lib/tuning.mjs. Empty for the pilot. variant.sh rewrites this line.
export const TUNING: { [k: string]: number } = {};

// How long a product oracle's bad reading may last before it counts (seconds).
export const STALE_GRID_SECONDS = 15;
export const GRID_IN_REPORT_SECONDS = 10;
export const PANELS_SECONDS = 15;
// After an error dialog's OK (owner decision a, 2026-11-26) only Wait is offered for this long, so INV_PANELS_STAY
// (PANELS_SECONDS) is read before Reload recovers (spec.ts recoverFromError, okRules.ts afterOkPhase).
// The window holds only while the panels are gone, or for OK_GRACE_MS right after the OK (the panels can take a moment
// to vanish): F1 raised the engine error about 30 times in 10 min, so a full window after every OK would eat the run.
export const OK_READING_MS = (PANELS_SECONDS + 3) * 1000;
export const OK_GRACE_MS = 4000;
export const SPINNER_SECONDS = 60;
export const BUSY_SECONDS = 90;
// Busy this long without a break counts as stuck: spec.ts escapeStuck offers Escape and the shown Cancel buttons.
export const STUCK_SECONDS = 20;

// Removal tracker: an "x"-removed object still in Report Objects this long after the click counts as "stayed"
// (R6: 10 s); the Undo reading waits this long after the grid shows the removal; a removal the grid has not shown
// after UNDO_GIVE_UP_MS is dropped from the Undo check; a removed name stays "recent" (stale grid) this long.
// While an Undo reading is pending, exploration holds (only Wait) for at most UNDO_HOLD_MS after the removal (X9a:
// without the hold, the next control click came 37-400 ms after each "x" and dropped every reading).
export const GONE_STAYED_MS = 10000;
export const UNDO_SETTLE_MS = 800;
export const UNDO_GIVE_UP_MS = 15000;
export const UNDO_HOLD_MS = 4000;
export const RECENT_REMOVAL_MS = 120000;

// A burst repeats the same control, at most this many clicks in a row (defect BCIN-10935: clicks during a pending
// template update were dropped).
export const BURST_MAX = 5;
