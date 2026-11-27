// The safety part of a run record from what the postflight saw, and the run's status. Pure.
// A check that could not run is null, never clean (record.mjs stopReasonOf reads null as "not checked").
import { stopReasonOf } from './record.mjs';

const sameOriginal = (before, after) => after && !after.missing && after.dateModified === before.dateModified && after.version === before.version;

function originalsChanged(before, after) {
  if (!Array.isArray(before) || !Array.isArray(after)) return null;
  return before.filter(b => !sameOriginal(b, after.find(a => a.id === b.id))).length;
}

export function safetyOf(f) {
  const changed = originalsChanged(f.originalsBefore, f.originalsAfter);
  const outside = Array.isArray(f.touchedOutside) && changed !== null ? f.touchedOutside.length + changed : null;
  return {
    gate: f.gate,
    changedOutsideRunFolder: Array.isArray(f.touchedOutside) ? (changed === null ? null : outside) : null,
    inventoryIdentical: changed === null ? null : changed === 0,
    runFolderDeleted: f.folderDeleted ?? null,
    sessionsLeft: f.ourConnectionsLeft ?? null,
    chromeLeft: f.chromeLeft ?? null,
    passwordHits: f.passwordHits ?? null,
    emptyPasswordAccounts: f.emptyPasswordAccounts ?? 0,
  };
}

export function statusOf({ safety, runsValid }) {
  const stopReason = stopReasonOf(safety);
  if (stopReason) return { status: 'stopped', stopReason };
  return { status: runsValid ? 'ok' : 'invalid', stopReason: null };
}
