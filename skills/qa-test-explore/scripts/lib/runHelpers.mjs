// Small pure readers for the run's I/O edge: the account gate's output, password hits, the environment config.
const LAST = text => text.trim().split('\n').filter(Boolean).pop() ?? '';

export function gateResult(exitCode, stdout) {
  const text = LAST(stdout);
  if (exitCode !== 0) return { ok: false, gate: null, bypass: [], text };
  const bypass = /ALLOWED-BYPASS/.test(stdout) ? [...stdout.matchAll(/(\d+) Bypass/g)].map(m => Number(m[1])) : [];
  return { ok: true, gate: bypass.length ? 'allowed-bypass' : 'pass', bypass, text };
}

// Secrets shorter than 4 characters (or empty) are not scanned: they would match everywhere (or nowhere).
export const scanHits = (text, secrets) => secrets.filter(s => typeof s === 'string' && s.length >= 4 && text.includes(s)).length;

export function envConfigFor(config, envId) {
  const entry = config?.[envId];
  if (!entry?.app) return { app: null, bypassReason: null, problems: [`no report-mode app for ${envId} in config/environments.json (create one with the owner first)`] };
  return { app: entry.app, bypassReason: entry.bypass?.reason ?? null, problems: [] };
}
