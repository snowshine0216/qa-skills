// Metric registry: each metric turns a (filtered) ledger into claim units.
// Unit: { date, week, project, view, job, model, hit } where hit = true | false | null (pending).
// For "lower is better" metrics hit marks the bad event; for counts hit is ignored.
// Adding a lane = adding an entry here; tiles, skills table and breakdown pick it up.
import { weekStart } from '../data/dates.js';

const TC_DIMS = ['project', 'view', 'job', 'model', 'week'];
const LANE_DIMS = ['project', 'model', 'week'];

const unit = (row, hit) => ({
  date: row.date, week: weekStart(row.date), project: row.project, view: row.view ?? null, job: row.job ?? null, model: row.model, hit,
});

const isSettledDefect = (d) => d.outcome !== 'pending';
const verifyAge = (row, asOf) => (Date.parse(asOf) - Date.parse(row.date)) / 86400000;
const laneUnits = (rows) => rows.map((row) => unit(row, row.ok));

export const METRICS = Object.freeze([
  { id: 'prod-precision', title: 'Prod defect precision', group: 'Grok pipeline', kind: 'rate', better: 'higher', headline: true, dims: TC_DIMS,
    units: (L) => L.tcs.filter((t) => t.defect).map((t) => unit(t, isSettledDefect(t.defect) ? t.defect.outcome !== 'rejected' : null)),
    how: 'AI-filed defects confirmed real (Fixed, Done, Won’t Fix) ÷ AI-filed defects settled. Open defects are pending.' },
  { id: 'triage-precision', title: 'Triage precision (prod)', group: 'Grok pipeline', kind: 'rate', better: 'higher', headline: true, dims: TC_DIMS,
    units: (L) => L.tcs.filter((t) => t.triage === 'Possible prod' && (t.hand === 'Product' || t.hand === 'Hand pass (script)')).map((t) => unit(t, t.hand === 'Product')),
    how: '“Possible prod” TCs the hand repro confirmed as product ÷ “Possible prod” TCs with a conclusive hand verdict.' },
  { id: 'misclassified', title: 'Misclassified product', group: 'Grok pipeline', kind: 'rate', better: 'lower', headline: true, dims: TC_DIMS,
    units: (L) => L.tcs.filter((t) => t.misclass || (t.triage === 'Possible prod' && t.hand === 'Product')).map((t) => unit(t, Boolean(t.misclass))),
    how: 'Product issues first classed script, false alarm or env (proved by hand flip, Fix Bot bounce or late defect) ÷ all product issues found.' },
  { id: 'fallback', title: 'Fallback rate', group: 'Grok pipeline', kind: 'rate', better: 'lower', headline: true, dims: TC_DIMS,
    units: (L) => L.tcs.map((t) => unit(t, Boolean(t.fallbackReason))),
    how: '(BLOCKED + INCONCLUSIVE + ENV HOLD + not assessed) ÷ failed TCs handled.' },
  { id: 'fix-success', title: 'Fix success (stays green)', group: 'Script fix', kind: 'rate', better: 'higher', headline: true, dims: TC_DIMS,
    units: (L) => L.tcs.filter((t) => t.fix).map((t) => unit(t, t.fix.after === 'pending' ? null : t.fix.step === 7)),
    how: 'TCs green in the next 3 daily runs after merge and not re-failed within 14 days ÷ TCs handed to the Fix Bot. Fixes still inside the window are pending.' },
  { id: 'false-fix', title: 'False-fix rate', group: 'Script fix', kind: 'rate', better: 'lower', headline: true, dims: TC_DIMS,
    units: (L) => L.tcs.filter((t) => t.fix && t.fix.step >= 6).map((t) => unit(t, t.fix.after === 'pending' ? null : t.fix.after === 'refailed')),
    how: 'Merged fixes that re-failed within 14 days ÷ merged fixes past the window.' },
  { id: 'unauthorized', title: 'Unauthorized updates', group: 'Script fix', kind: 'rate', better: 'lower', headline: true, dims: TC_DIMS,
    units: (L) => L.tcs.filter((t) => t.fix && t.fix.step >= 5).map((t) => unit(t, Boolean(t.fix.risky && !t.fix.risky.approved))),
    how: 'Fix PRs with a risky change (assertion loosened, baseline, skip, timeout/retry, product code) not in the approved assertion table ÷ fix PRs.' },
  { id: 'verify-precision', title: 'Verify-pass precision (RTT)', group: 'Skill calls', kind: 'rate', better: 'higher', headline: true, dims: LANE_DIMS,
    units: (L, asOf) => L.lanes.verify.filter((v) => v.label === 'pass').map((v) => unit(v, verifyAge(v, asOf) < 30 ? null : !v.reopened)),
    how: 'ai-verify-pass defects (legacy ai-fix-confirmation counts as pass) not reopened within 30 days ÷ passes at least 30 days old.' },
  { id: 'verify-block', title: 'Verify block rate', group: 'Skill calls', kind: 'rate', better: 'lower', dims: LANE_DIMS,
    units: (L) => L.lanes.verify.map((v) => unit(v, v.label === 'block')),
    how: 'ai-verify-block ÷ (ai-verify-pass + ai-verify-block).' },
  { id: 'ai-verified', title: 'AI-verified defects (ai-verify-pass)', group: 'Skill calls', kind: 'count', dims: LANE_DIMS,
    units: (L) => L.lanes.verify.filter((v) => v.label === 'pass').map((v) => unit(v, true)), how: 'Count of defects labelled ai-verify-pass (incl. legacy).' },
  { id: 'ai-filed', title: 'AI-filed defects', group: 'Grok pipeline', kind: 'count', dims: LANE_DIMS,
    units: (L) => [...L.tcs.filter((t) => t.defect).map((t) => unit(t, true)), ...laneUnits(L.lanes.runDefect)], how: 'Defects filed by the Grok pipeline or qa-test-run.' },
  { id: 'plan-accept', title: 'Plan acceptance precision', group: 'Skill calls', kind: 'rate', better: 'higher', dims: LANE_DIMS,
    units: (L) => laneUnits(L.lanes.planScenario), how: 'Scenarios kept or edited at approval ÷ scenarios drafted.' },
  { id: 'run-finding', title: 'Finding precision', group: 'Skill calls', kind: 'rate', better: 'higher', dims: LANE_DIMS,
    units: (L) => laneUnits(L.lanes.runFinding), how: 'Findings verdict real or duplicate ÷ findings with a verdict.' },
  { id: 'run-defect', title: 'Filed-defect precision (qa-test-run)', group: 'Skill calls', kind: 'rate', better: 'higher', dims: LANE_DIMS,
    units: (L) => laneUnits(L.lanes.runDefect), how: 'Defects filed by qa-test-run confirmed real ÷ settled.' },
  { id: 'fix-direct', title: 'Fix success (direct calls)', group: 'Skill calls', kind: 'rate', better: 'higher', dims: LANE_DIMS,
    units: (L) => laneUnits(L.lanes.fixDirect), how: 'Direct qa-wdio-fix-jobs TCs that stay green ÷ TCs attempted.' },
  { id: 'author-ci', title: 'CI green on first run', group: 'Skill calls', kind: 'rate', better: 'higher', dims: LANE_DIMS,
    units: (L) => laneUnits(L.lanes.authorPr), how: 'qa-wdio-author PRs green on their first CI run ÷ merged PRs.' },
  { id: 'escape-rate', title: 'Escape rate', group: 'Skill calls', kind: 'rate', better: 'lower', dims: LANE_DIMS,
    units: (L) => laneUnits(L.lanes.escape), how: 'Customer escapes ÷ all defects on features that went through the AI QA skills.' },
]);

export const metricById = (id) => METRICS.find((m) => m.id === id) ?? METRICS[0];
