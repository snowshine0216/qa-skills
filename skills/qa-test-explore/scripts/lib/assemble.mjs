// One run's record parts from what the flow collected. Pure.
import { matchKnown } from './known.mjs';
import { classesOf } from './classes.mjs';
import { objectIdsFromUrls } from './touched.mjs';
import { buildRecord } from './record.mjs';

// The URLs a run visited: Bombadil's state url and the abstractLocation snapshot (both recorded per state).
export function urlsOf(states) {
  const of = s => [s?.metadata?.state?.url, (s?.metadata?.snapshots ?? []).find(x => x?.name === 'abstractLocation')?.value?.pathname];
  return [...new Set(states.flatMap(of).filter(u => typeof u === 'string'))];
}

export const touchedIds = states => objectIdsFromUrls(urlsOf(states));

export function runClasses(states, n, known) {
  return matchKnown(classesOf(states), known).map(c => ({ id: c.id, property: c.property, item: c.item, run: n, first: c.first, known: c.known }));
}

const minutesBetween = (a, b) => Math.round(((b - a) / 60000) * 10) / 10;
const iso = ms => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

export function runRecord({ ctx, plan, inputs, gate, runs, classes, replays = [], deferred = [], startedMs, endedMs, safety, status, postflightErrors = [] }) {
  return buildRecord({
    runId: ctx.runId, key: inputs.key ?? null, startedAt: iso(startedMs), endedAt: iso(endedMs),
    inputs: { source: inputs.source, runDir: inputs.runDir ?? null, envId: inputs.envId, envUrl: inputs.envUrl ?? null, build: inputs.build ?? null, projectId: inputs.projectId ?? null },
    account: { prefix: plan.vars.gatePrefix, gate: gate.gate, bypass: gate.bypass ?? [] },
    profile: { surface: 'report-editor', version: ctx.profileVersion },
    save: plan.save, runs, classes, replays, deferred,
    liveMinutes: minutesBetween(startedMs, endedMs), agentCostUsd: null, safety, ...status, postflightErrors,
  });
}
