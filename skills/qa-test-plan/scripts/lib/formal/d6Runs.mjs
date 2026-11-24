// The D6 Bombadil runs (2026-11-24) and the human verdicts recorded for them, cited from
// docs/plans/2026-11-24-formal-coverage-base-model/measure/results.md (the results table and "The recurring lead")
// and measure/replay-browse.md ("Gate result: 0/3"). pbt-summary.mjs --import-d6 reads each run's run.log only.
// Surface-level history: featureKey null. Pure data.
const REPLAY_BROWSE = Object.freeze({ attempts: 3, reproduced: 0 });

export const D6_RUNS = Object.freeze([
  {
    // results.md, M1: "0 clicks in 6 min", "driver stalled", "none (7,234 spec violations)", verdict "tool: the busy
    // check matched a static span.icon-spinner in the prompt dialog". Both spec properties are spinner checks.
    id: 'M1', target: 'RPT_BOMBADIL_M1_20261124', verdict: 'tool',
    triage: { INV_BUSY_clears: 'tool', INV_LOAD_spinnerClears: 'tool' },
    userVisible: { INV_BUSY_clears: false, INV_LOAD_spinnerClears: false },
    replay: null,
  },
  {
    // results.md, M1b: "same, with the selector fix", "6 clicks", "no actions available", "none", verdict "tool".
    id: 'M1b', target: 'RPT_BOMBADIL_M1_20261124', verdict: 'tool', triage: {}, userVisible: {}, replay: null,
  },
  {
    // results.md, M2: user-visible "An unknown error has occurred" with the react-dnd invariant, verdict "lead, see
    // replay"; replay-browse.md: gate 0/3. The JS-level properties carry no verdict there, so they stay untriaged.
    id: 'M2', target: 'RPT_BOMBADIL_M2_20261124', verdict: 'lead',
    triage: { INV_ERR_noServerErrorDialog: 'lead' }, userVisible: {}, replay: REPLAY_BROWSE,
  },
  {
    // results.md, M3: "same error (8 onsets)", verdict "lead, see replay"; the same Browse lead, gate 0/3.
    id: 'M3', target: 'RPT_BOMBADIL_M3_20261124', verdict: 'lead',
    triage: { INV_ERR_noServerErrorDialog: 'lead' }, userVisible: {}, replay: REPLAY_BROWSE,
  },
]);

export const D6_SURFACE = 'report-editor';
export const D6_DIR = 'output/qa-formal-spike/2026-11-24/m-runs';
