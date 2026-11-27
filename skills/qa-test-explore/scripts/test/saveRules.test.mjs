// spec/saveRules.ts (X4 save fence): which Save may go ahead, when the fenced Save As may press Save, the Save As name
// counter, the ids a fenced Save As created, save completion, and the two save checks (INV_SAVED_CLEAN and
// INV_SAVE_ROUNDTRIP), each shown able to fail and able to pass.
import { describe, expect, it } from 'vitest';
import {
  freshSave, freshTrack, onFencedSaveAs, ROUNDTRIP_GIVE_UP_MS, ROUNDTRIP_STABLE_MS, roundtripStep, SAVE_AS_TRACK_MS,
  saveAllowed, saveAsName, saveAsReady, savedCleanViolation, saveStep, savingStep, trackStep, urlObjectId,
} from '../../profiles/report-editor/spec/saveRules.ts';

const COPY = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const NEW = 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const ORIGINAL = 'CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC';
const BASE = '/MicroStrategyLibrary/app/config/D0D0D0D0D0D0D0D0D0D0D0D0D0D0D0D0/B7CA92F04B9FAE8D941C3E9B7E0CD754';

describe('urlObjectId', () => {
  it('reads the object id of a direct /edit path, with or without K53--K46', () => {
    expect(urlObjectId(`${BASE}/${COPY}/K53--K46/edit`)).toBe(COPY);
    expect(urlObjectId(`${BASE}/${NEW}/edit`)).toBe(NEW);
  });

  it('is null off the editor or without a 32-hex id', () => {
    expect(urlObjectId(`${BASE}/${COPY}`)).toBeNull();
    expect(urlObjectId('/MicroStrategyLibrary/app')).toBeNull();
    expect(urlObjectId(`${BASE}/not-an-id/edit`)).toBeNull();
  });
});

describe('saveAllowed', () => {
  it('allows Save on a run copy and on an object a fenced Save As created', () => {
    expect(saveAllowed({ urlId: COPY, copies: [COPY], created: [] }).allow).toBe(true);
    expect(saveAllowed({ urlId: NEW, copies: [COPY], created: [NEW] }).allow).toBe(true);
  });

  it('ignores the case of the hex id', () => {
    expect(saveAllowed({ urlId: COPY.toLowerCase(), copies: [COPY], created: [] }).allow).toBe(true);
  });

  it('blocks Save on any other object, and when the URL names none', () => {
    expect(saveAllowed({ urlId: ORIGINAL, copies: [COPY], created: [NEW] })).toEqual({ allow: false, reason: 'not a run copy' });
    expect(saveAllowed({ urlId: null, copies: [COPY], created: [] })).toEqual({ allow: false, reason: 'no object id in the URL' });
    expect(saveAllowed({ urlId: COPY, copies: [], created: [] }).allow).toBe(false);
  });
});

describe('saveAsReady', () => {
  const ok = { folderShown: 'qa-run-1', runFolder: 'qa-run-1', certified: false, template: false, typeChanged: false };

  it('is ready only in the run folder, both boxes unchecked, the type unchanged', () => {
    expect(saveAsReady(ok)).toEqual({ ready: true, reason: 'run folder' });
  });

  it('refuses another folder, an empty run folder, a checked box, a changed type', () => {
    expect(saveAsReady({ ...ok, folderShown: 'My Reports' })).toEqual({ ready: false, reason: 'Save in shows another folder' });
    expect(saveAsReady({ ...ok, runFolder: '', folderShown: '' }).ready).toBe(false);
    expect(saveAsReady({ ...ok, certified: true }).reason).toBe('Certified Report is checked');
    expect(saveAsReady({ ...ok, template: true }).reason).toBe('Set as Template is checked');
    expect(saveAsReady({ ...ok, typeChanged: true }).reason).toBe('Save as type changed');
  });

  it('refuses any reading it could not make (null)', () => {
    expect(saveAsReady({ ...ok, folderShown: null }).ready).toBe(false);
    expect(saveAsReady({ ...ok, certified: null }).ready).toBe(false);
    expect(saveAsReady({ ...ok, template: null }).ready).toBe(false);
    expect(saveAsReady({ ...ok, typeChanged: null }).ready).toBe(false);
  });

  it('compares the folder name trimmed', () => {
    expect(saveAsReady({ ...ok, folderShown: '  qa-run-1 ' }).ready).toBe(true);
  });
});

describe('the Save As name counter and the created ids', () => {
  it('names each fenced Save As <prefix>_<n>, counting from 1', () => {
    const one = onFencedSaveAs(freshTrack(), 1000, COPY);
    const two = onFencedSaveAs(one, 5000, COPY);
    expect([saveAsName('xpl', one.count), saveAsName('xpl', two.count)]).toEqual(['xpl_1', 'xpl_2']);
  });

  // The view trackStep reads: the save completed this state (savingStep), or failed, and whether the dialog is up.
  const tv = o => ({ now: 0, urlId: COPY, modal: false, saving: false, completed: null, failed: false, ...o });
  const done = { at: 2500, id: NEW, units: null };

  it('adds the new URL id once the fenced Save As completed, once', () => {
    const saving = trackStep(onFencedSaveAs(freshTrack(), 1000, COPY), tv({ now: 2000, saving: true }));
    const t = trackStep(saving, tv({ now: 3000, urlId: NEW, completed: done }));
    expect(t.created).toEqual([NEW]);
    expect(t.pending).toBeNull();
    const again = trackStep(onFencedSaveAs(t, 4000, NEW), tv({ now: 5000, urlId: NEW, saving: true }));
    expect(trackStep(again, tv({ now: 6000, urlId: NEW, completed: done })).created).toEqual([NEW]);
  });

  it('adds nothing without a fenced Save As, or after the tracking window', () => {
    expect(trackStep(freshTrack(), tv({ now: 3000, urlId: NEW, completed: done })).created).toEqual([]);
    const late = trackStep(onFencedSaveAs(freshTrack(), 1000, COPY), tv({ now: 1000 + SAVE_AS_TRACK_MS + 1, modal: true }));
    expect(late.pending).toBeNull();
    expect(trackStep(late, tv({ now: 3e6, urlId: NEW, completed: done })).created).toEqual([]);
  });

  it('keeps waiting while the dialog is up, or the save runs, or the URL still names the source or nothing', () => {
    const p = onFencedSaveAs(freshTrack(), 1000, COPY);
    expect(trackStep(p, tv({ now: 2000, modal: true })).pending).toEqual({ at: 1000, fromId: COPY, saving: false, saved: false });
    const s = trackStep(p, tv({ now: 2000, saving: true }));
    expect(s.pending).toEqual({ at: 1000, fromId: COPY, saving: true, saved: false });
    const c = trackStep(s, tv({ now: 3000, completed: { at: 3000, id: COPY, units: null } }));
    expect(c.pending).toEqual({ at: 1000, fromId: COPY, saving: true, saved: true });
    expect(trackStep(c, tv({ now: 3500, urlId: null })).pending).toEqual(c.pending);
    expect(trackStep(c, tv({ now: 4000, urlId: NEW })).created).toEqual([NEW]);
  });

  // Review F10: a Save As that never completed must not make the next object Save-allowed.
  it('a URL change before the save completed is not an object it created', () => {
    const s = trackStep(onFencedSaveAs(freshTrack(), 1000, COPY), tv({ now: 2000, saving: true }));
    const moved = trackStep(s, tv({ now: 2500, urlId: NEW, saving: true }));
    expect(moved.created).toEqual([]);
  });

  it('a failed Save As (error dialog), then a navigation, creates nothing', () => {
    const s = trackStep(onFencedSaveAs(freshTrack(), 1000, COPY), tv({ now: 2000, saving: true }));
    const failed = trackStep(s, tv({ now: 3000, failed: true }));
    expect(failed.pending).toBeNull();
    expect(trackStep(failed, tv({ now: 4000, urlId: ORIGINAL })).created).toEqual([]);
  });

  it('a cancelled Save As (the dialog closed with no save started) clears the pending, so a later Save and navigation create nothing', () => {
    const asked = trackStep(onFencedSaveAs(freshTrack(), 1000, COPY), tv({ now: 1500, modal: true }));
    const cancelled = trackStep(asked, tv({ now: 2000 }));
    expect(cancelled.pending).toBeNull();
    const plainSave = trackStep(trackStep(cancelled, tv({ now: 3000, saving: true })), tv({ now: 4000, completed: { at: 4000, id: COPY, units: null } }));
    expect(trackStep(plainSave, tv({ now: 5000, urlId: ORIGINAL })).created).toEqual([]);
  });
});

describe('savingStep: a completed save is the waitBox seen, then gone, with no error dialog', () => {
  const v = (o) => ({ now: 0, saving: false, error: false, urlId: COPY, units: ['Region', 'Revenue'], ...o });
  const idle = freshSave().saving;

  it('completes when the waitBox goes away cleanly, with the id and units of that moment', () => {
    const s = savingStep(savingStep(idle, v({ now: 1000, saving: true })), v({ now: 2500 }));
    expect(s.completed).toEqual({ at: 2500, id: COPY, units: ['Region', 'Revenue'] });
    expect(s.phase).toBe('idle');
  });

  it('does not complete with an error dialog up, or without a waitBox first', () => {
    const failed = savingStep(savingStep(idle, v({ now: 1000, saving: true })), v({ now: 2500, error: true }));
    expect(failed.completed).toBeNull();
    expect(failed.failed).toBe(1);
    expect(savingStep(idle, v({ now: 2500 })).completed).toBeNull();
  });
});

describe('roundtripStep: INV_SAVE_ROUNDTRIP', () => {
  const saved = { saved: { id: COPY, units: ['Region', 'Year', 'Revenue'] }, check: null };
  const v = (o) => ({ now: 0, newPage: false, urlId: COPY, units: null, ...o });
  // A fresh page of the saved object at t=10000, then its units, unchanged until `until`.
  const reopen = (units, until) => {
    const [a] = roundtripStep(saved, v({ now: 10000, newPage: true }));
    const [b] = roundtripStep(a, v({ now: 11000, units }));
    return roundtripStep(b, v({ now: until, units }));
  };

  it('able to fail: the reopened copy lost a unit it was saved with', () => {
    const [after, violation] = reopen(['Region', 'Revenue'], 11000 + ROUNDTRIP_STABLE_MS);
    expect(violation).toBe('Report Objects after reopening differ from the save: missing [Year], extra []');
    expect(after.saved).toBeNull();
  });

  it('holds when the reopened copy shows the saved units (any order)', () => {
    const [after, violation] = reopen(['Revenue', 'Region', 'Year'], 11000 + ROUNDTRIP_STABLE_MS);
    expect(violation).toBeNull();
    expect(after.saved).toBeNull();
  });

  it('waits until the units have settled, and reads nothing before a fresh page of that id', () => {
    expect(reopen(['Region'], 11000 + ROUNDTRIP_STABLE_MS - 1)[1]).toBeNull();
    expect(roundtripStep(saved, v({ now: 10000, units: ['Region'] }))[0].check).toBeNull();
    expect(roundtripStep(saved, v({ now: 10000, newPage: true, urlId: ORIGINAL }))[0].check).toBeNull();
  });

  it('gives up with no violation when the units never settle', () => {
    const [a] = roundtripStep(saved, v({ now: 10000, newPage: true }));
    const [b, violation] = roundtripStep(a, v({ now: 10000 + ROUNDTRIP_GIVE_UP_MS + 1, units: null }));
    expect(violation).toBeNull();
    expect(b.saved).toBeNull();
  });
});

describe('saveStep: completion, created ids and the round trip together', () => {
  const v = (o) => ({ now: 0, newPage: false, saving: false, error: false, urlId: COPY, units: ['Region', 'Year'], ...o });

  it('arms the round trip at a completed save and reads it on the next fresh page', () => {
    const [a] = saveStep(freshSave(), v({ now: 1000, saving: true }));
    const [b] = saveStep(a, v({ now: 2000 }));
    expect(b.roundtrip.saved).toEqual({ id: COPY, units: ['Region', 'Year'] });
    const [c] = saveStep(b, v({ now: 5000, newPage: true, units: null }));
    const [d] = saveStep(c, v({ now: 6000, units: ['Region'] }));
    expect(saveStep(d, v({ now: 6000 + ROUNDTRIP_STABLE_MS, units: ['Region'] }))[1]).toMatch(/missing \[Year\]/);
  });

  it('a failed or cancelled Save As, then another report: that report is not Save-allowed (review F10)', () => {
    const armed = { ...freshSave(), track: onFencedSaveAs(freshTrack(), 500, COPY) };
    const [a] = saveStep(armed, v({ now: 1000, saving: true }));
    const [failed] = saveStep(a, v({ now: 2000, error: true }));
    const [f2] = saveStep(failed, v({ now: 3000, urlId: ORIGINAL }));
    expect(f2.track.created).toEqual([]);
    const [b] = saveStep(armed, v({ now: 1000, modal: true }));
    const [cancelled] = saveStep(b, v({ now: 2000 }));
    const [c2] = saveStep(cancelled, v({ now: 3000, urlId: ORIGINAL }));
    expect(c2.track.created).toEqual([]);
  });

  it('a Save As: the URL moves to the new id, which joins created and becomes the round trip id', () => {
    const start = { ...freshSave(), track: onFencedSaveAs(freshTrack(), 500, COPY) };
    const [a] = saveStep(start, v({ now: 1000, saving: true }));
    const [b] = saveStep(a, v({ now: 2000 }));
    const [c] = saveStep(b, v({ now: 2500, urlId: NEW }));
    expect(c.track.created).toEqual([NEW]);
    expect(c.roundtrip.saved.id).toBe(NEW);
  });
});

describe('savedCleanViolation: INV_SAVED_CLEAN', () => {
  it('able to fail: a Close on a clean saved report brought up the save question', () => {
    expect(savedCleanViolation({ at: 1, dirty: false, asked: false, clean: true }, true))
      .toBe('Close asked to save right after a completed save with no change since');
  });

  it('holds with no save question, a report that was not clean, or a question already read', () => {
    expect(savedCleanViolation({ at: 1, dirty: false, asked: false, clean: true }, false)).toBeNull();
    expect(savedCleanViolation({ at: 1, dirty: true, asked: false, clean: false }, true)).toBeNull();
    expect(savedCleanViolation({ at: 1, dirty: false, asked: true, clean: true }, true)).toBeNull();
    expect(savedCleanViolation(null, true)).toBeNull();
  });
});
