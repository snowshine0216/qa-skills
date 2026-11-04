// D3 (owner, accepted 2026-11-04; pulled into M1b): an area with no installed source shows one
// "Not set up · <action>" line instead of a grid of unknowns. Pure: derived from the calendar body and the
// executor's own setup steps (`local-feature-execution` when QA_PLANS_ROOT is unset).
const FEATURE_SETUP = 'local-feature-execution'
const entry = (id, reason, action) => ({ id, reason, action })

const scriptInstalled = body => (body.sources ?? []).some(source => source?.envelope?.type === 'script-job-outcomes')
const rcaStagesInstalled = body => body.rca?.stages?.status !== 'unavailable'
const candidatesRetained = body => (body.quality?.span?.rows ?? []).length > 0 || (body.quality?.qualified ?? []).length > 0

export function areaSetup(body, setup = []) {
  const featureMissing = setup.some(step => step.id === FEATURE_SETUP)
  return [
    ...(scriptInstalled(body) ? [] : [entry('script-outcomes', 'SCRIPT_PRODUCER_NOT_INSTALLED',
      'Install the automatic script-outcome producer (#1119), then Sync.')]),
    ...(rcaStagesInstalled(body) ? [] : [entry('rca-stages', 'RCA_STAGE_SOURCE_NOT_INSTALLED',
      'Install a four-stage RCA event source (candidate approved → draft approved → posted → knowledge collected), then Sync.')]),
    ...(featureMissing && !candidatesRetained(body) ? [entry('candidate-quality', 'FEATURE_UNCONFIGURED',
      'Set up Feature evidence first (QA_PLANS_ROOT), then Sync.')] : []),
  ]
}
