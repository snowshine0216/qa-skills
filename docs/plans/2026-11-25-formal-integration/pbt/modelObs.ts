// T3.4: the S2 "modelObs" extractor (observe-extract.ts), wired behind config.ts MODEL_OBS. Each state gets a
// snapshot named "modelObs" (Bombadil names a snapshot after the const that holds the extractor) with the
// formal-observed/v1 fields observe-dom.js can read: screen, retrieval, grid, ro, undo (real object names).
// skills/qa-test-plan/scripts/bombadil-observed.mjs turns them into an observed trace for check-trace.mjs.
// variant.sh copies observe-dom.js into the run copy and points this import at it.
// observe-dom.js's undo, retrieval, ask and consume readings are UNVERIFIED (see that file).
import { always } from "@antithesishq/bombadil";
import { extract } from "@antithesishq/bombadil/browser";
import { MODEL_OBS } from "./config.ts";
import { observeReportEditor } from "../../../../skills/qa-test-plan/references/models/report-editor/observe-dom.js";

type Obs = { [field: string]: string | boolean | string[] } | null;

// null when the switch is off or the reading throws (a throw would leave the cell empty).
const modelObs = extract((s): Obs => {
  if (!MODEL_OBS) return null;
  try {
    return observeReportEditor(s.document, s.window.location) as Obs;
  } catch {
    return null;
  }
});

// Holds in every state; it exists so Bombadil evaluates modelObs in every state.
export const OBS_recorded = always(() => modelObs.current === undefined || modelObs.current === null || typeof modelObs.current === "object");
