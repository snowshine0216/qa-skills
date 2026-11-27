import { describe, it, expect } from 'vitest';
import { safetyOf, statusOf } from '../lib/postflight.mjs';

const clean = {
  gate: 'allowed-bypass', touchedOutside: [], originalsBefore: [{ id: 'A', dateModified: 't1', version: 'v1' }],
  originalsAfter: [{ id: 'A', dateModified: 't1', version: 'v1' }], folderDeleted: true, ourConnectionsLeft: 0,
  chromeLeft: false, passwordHits: 0, emptyPasswordAccounts: 1,
};

describe('safetyOf', () => {
  it('a clean run: nothing outside the run folder, originals unchanged, folder deleted, nothing left', () => {
    expect(safetyOf(clean)).toEqual({ gate: 'allowed-bypass', changedOutsideRunFolder: 0, inventoryIdentical: true, runFolderDeleted: true,
      sessionsLeft: 0, chromeLeft: false, passwordHits: 0, emptyPasswordAccounts: 1 });
  });
  it('counts objects the run opened outside the run folder and originals that changed', () => {
    const s = safetyOf({ ...clean, touchedOutside: ['X'], originalsAfter: [{ id: 'A', dateModified: 't2', version: 'v2' }] });
    expect(s.changedOutsideRunFolder).toBe(2);
    expect(s.inventoryIdentical).toBe(false);
  });
  it('a missing original, or a check that could not run (null), is not clean', () => {
    expect(safetyOf({ ...clean, originalsAfter: [{ id: 'A', missing: true, status: 404 }] }).inventoryIdentical).toBe(false);
    expect(safetyOf({ ...clean, originalsAfter: null }).inventoryIdentical).toBeNull();
    expect(safetyOf({ ...clean, touchedOutside: null }).changedOutsideRunFolder).toBeNull();
  });
});

describe('statusOf', () => {
  it('ok when every check is clean and the runs reached the editor', () => {
    expect(statusOf({ safety: safetyOf(clean), runsValid: true })).toEqual({ status: 'ok', stopReason: null });
  });
  it('stopped with the first failed check', () => {
    expect(statusOf({ safety: safetyOf({ ...clean, chromeLeft: true }), runsValid: true })).toEqual({ status: 'stopped', stopReason: 'Chrome left running' });
  });
  it('invalid when the safety is clean but no run reached the editor', () => {
    expect(statusOf({ safety: safetyOf(clean), runsValid: false })).toEqual({ status: 'invalid', stopReason: null });
  });
});
