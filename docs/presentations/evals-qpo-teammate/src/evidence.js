import {
  agreementRate,
  bootstrapKappaInterval,
  cohenKappa,
  wilsonInterval,
} from './statistics.js';

export const JUDGE_SOURCE_PATH = 'output/qa-plan-orchestrator-static-streamlined-v6/BCIN-8194/runs/s4-repeat-r3-3/semantic_comparison.json';
export const JUDGE_METHOD_NOTE = `Derived from ${JUDGE_SOURCE_PATH}. The interval uses 20,000 paired-row bootstrap resamples, LCG seed 0x12345678, and endpoints at floor(p × (B − 1)). These are presentation derivations, not metrics emitted by the harness.`;
const JUDGE_SOURCE_SHA256 = '0cb7d94f16467abd03a4f8c379d483c1e47d5933bf842c69602d21d1c59e6da3';
const JUDGE_STATUS = 'Derived, non-official';
const METRIC_NAMES = Object.freeze(['agreement', 'wilson', 'kappa', 'bootstrap']);
const BOOTSTRAP_OPTIONS = Object.freeze({
  iterations: 20_000,
  seed: 0x12345678,
  lowerQuantile: 0.025,
  upperQuantile: 0.975,
});

const result = (status) => Object.freeze({ status });
const percent = (value) => `${(value * 100).toFixed(2)}%`;

const deriveDisplayMetrics = (fixture) => {
  if (fixture?.source_path !== JUDGE_SOURCE_PATH || fixture?.source_sha256 !== JUDGE_SOURCE_SHA256) {
    throw new Error('fixture source identity mismatch');
  }
  const agreement = agreementRate(fixture.pairs);
  const wilson = wilsonInterval(agreement.agreements, agreement.total);
  const kappa = cohenKappa(fixture.pairs);
  const bootstrap = bootstrapKappaInterval(fixture.pairs, BOOTSTRAP_OPTIONS);

  return Object.freeze({
    agreement: `${agreement.agreements} / ${agreement.total} = ${percent(agreement.rate)}`,
    wilson: `${percent(wilson.lower)}–${percent(wilson.upper)}`,
    kappa: `κ ≈ ${kappa.kappa.toFixed(3)}`,
    bootstrap: `${bootstrap.lower.toFixed(3)}–${bootstrap.upper.toFixed(3)}`,
  });
};

const readPanel = (document) => {
  const root = document.querySelector('[data-judge-evidence]');
  if (!root) return null;
  const metrics = Object.fromEntries(METRIC_NAMES.map((name) => {
    const element = root.querySelector(`[data-judge-metric="${name}"]`);
    if (!element) throw new Error(`missing ${name} fallback`);
    return [name, element];
  }));
  const method = root.querySelector('[data-judge-method]');
  const status = root.querySelector('[data-judge-status]');
  const warning = root.querySelector('[data-judge-warning]');
  if (!method || !status || !warning) throw new Error('missing evidence integrity hooks');
  return Object.freeze({ root, metrics: Object.freeze(metrics), method, status, warning });
};

const showWarning = (panel, message) => {
  if (panel) {
    panel.root.dataset.integrity = 'warning';
    panel.warning.hidden = false;
    panel.warning.textContent = `Data-integrity warning: ${message}`;
  }
  return result('warning');
};

const verifyFallback = (panel, display) => {
  const mismatches = METRIC_NAMES.filter(
    (name) => panel.metrics[name].textContent.trim() !== display[name],
  );
  if (panel.status.textContent.trim() !== JUDGE_STATUS) mismatches.push('status');
  if (panel.method.textContent.trim() !== JUDGE_METHOD_NOTE) mismatches.push('method note');
  if (mismatches.length > 0) throw new Error(`rounding mismatch in ${mismatches.join(', ')}`);
};

const renderVerified = (panel, display) => {
  METRIC_NAMES.forEach((name) => { panel.metrics[name].textContent = display[name]; });
  panel.root.dataset.integrity = 'verified';
  panel.warning.hidden = true;
  panel.warning.textContent = '';
};

const loadLocalFixture = async () => {
  const url = new URL('../test/fixtures/s4-repeat-r3-3-pairs.json', import.meta.url);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`fixture load failed (${response.status})`);
  return response.json();
};

export const initJudgeEvidence = async (document, loadFixture = loadLocalFixture) => {
  let panel;
  try {
    panel = readPanel(document);
    if (!panel) return result('unavailable');
    const fixture = await loadFixture();
    const display = deriveDisplayMetrics(fixture);
    verifyFallback(panel, display);
    renderVerified(panel, display);
    return result('verified');
  } catch (error) {
    return showWarning(panel, error instanceof Error ? error.message : 'verification failed');
  }
};
