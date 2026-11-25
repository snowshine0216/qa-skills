// NOT WIRED into any run. S2 trace validation spike: a Bombadil extractor that records what the report editor
// shows, as a snapshot named "modelObs", so `bombadil trace <run.bin> --json` carries an observation per state.
// skills/qa-test-plan/scripts/bombadil-observed.mjs prefers a modelObs snapshot over the R6 fallback (URL + chip
// "x" names), and maps its real object names to model units through <feature-dir>/model/observe.json.
//
// To use it, add these lines to a copy of the R6 spec (docs/plans/2026-11-24-formal-coverage-scorecard/r6-pbt/
// spec.ts). Unchecked assumptions, to settle on the first short run:
// - Bombadil names a snapshot after the const that holds the extractor (the R6 trace shows "featureTargets",
//   "goneBack", ... for non-exported consts); the name here must come out as "modelObs".
// - An extractor no property or action reads may not be evaluated; OBS_recorded below reads it and always holds.
// - Bombadil's spec bundler may refuse a relative .js import; then paste the body of observeReportEditor here.
// - observeReportEditor's undo, retrieval, ask and consume readings are UNVERIFIED (see observe-dom.js).
import { always } from "@antithesishq/bombadil";
import { extract } from "@antithesishq/bombadil/browser";
import { observeReportEditor } from "../../../../skills/qa-test-plan/references/models/report-editor/observe-dom.js";

// The default visibility check (getClientRects) needs the real browser layout, which an extractor has.
const modelObs = extract((s) => observeReportEditor(s.document, s.window.location));

// Holds in every state; it exists so Bombadil evaluates modelObs in every state.
export const OBS_recorded = always(() => modelObs.current === undefined || typeof modelObs.current === "object");
