// Pure rules for the X4 save fence and the two save checks (ADR 0061 decision 3). No imports, no DOM: save.ts and
// safety.ts run them in the page, vitest tests them (scripts/test/saveRules.test.mjs). Save is allowed only on a run
// copy or on an object a fenced Save As created; the fenced Save As presses Save only in the run folder with both
// boxes unchecked; a completed save arms INV_SAVE_ROUNDTRIP and clears INV_ASK's counted changes (askRules onSaved).
// Live facts (probe 2026-11-27, probe-2026-11-27.md): after Save As the URL moves to .../<newId>/edit and a
// "Saving..." wait box shows while it saves.

// How long after a fenced Save As a change of the URL's object id counts as the object it created.
export const SAVE_AS_TRACK_MS = 60000;
// INV_SAVE_ROUNDTRIP: Report Objects must stay unchanged this long before they are compared; give up after the other.
export const ROUNDTRIP_STABLE_MS = 5000;
export const ROUNDTRIP_GIVE_UP_MS = 60000;

const HEX = /\/([0-9A-Fa-f]{32})(?:\/K53--K46)?\/edit\/?$/;
export const urlObjectId = (path: string): string | null => {
  const m = HEX.exec(path || "");
  return m ? m[1].toUpperCase() : null;
};
const upper = (ids: string[]) => ids.map((id) => id.toUpperCase());

export type Allow = { allow: boolean; reason: string };
export const saveAllowed = ({ urlId, copies, created }: { urlId: string | null; copies: string[]; created: string[] }): Allow => {
  if (urlId === null) return { allow: false, reason: "no object id in the URL" };
  const mine = [...upper(copies), ...upper(created)].includes(urlId.toUpperCase());
  return mine ? { allow: true, reason: "run copy" } : { allow: false, reason: "not a run copy" };
};

export type SaveAsReading = { folderShown: string | null; runFolder: string; certified: boolean | null; template: boolean | null; typeChanged: boolean | null };
export const saveAsReady = (r: SaveAsReading): { ready: boolean; reason: string } => {
  const unread = (["folderShown", "certified", "template", "typeChanged"] as const).find((k) => r[k] === null);
  if (unread) return { ready: false, reason: `could not read ${unread}` };
  if (!r.runFolder.trim()) return { ready: false, reason: "no run folder" };
  if (String(r.folderShown).trim() !== r.runFolder.trim()) return { ready: false, reason: "Save in shows another folder" };
  if (r.certified) return { ready: false, reason: "Certified Report is checked" };
  if (r.template) return { ready: false, reason: "Set as Template is checked" };
  if (r.typeChanged) return { ready: false, reason: "Save as type changed" };
  return { ready: true, reason: "run folder" };
};

// A completed save: the wait box seen, then gone, with no error dialog. `completed` is set on that state only.
export type Completed = { at: number; id: string | null; units: string[] | null };

// The ids a fenced Save As created, and its name counter. The pending Save As (armed before its Save is pressed) turns
// into a created id only once that save completed and the URL names another object (review F10). It is dropped when
// the save fails, when the dialog closes with no save started (a cancel; a save too quick to see is dropped too,
// which only blocks Save), and after SAVE_AS_TRACK_MS.
export type Pending = { at: number; fromId: string | null; saving: boolean; saved: boolean };
export type Track = { count: number; created: string[]; pending: Pending | null };
export type TrackView = { now: number; urlId: string | null; modal: boolean; saving: boolean; completed: Completed | null; failed: boolean };
export const freshTrack = (): Track => ({ count: 0, created: [], pending: null });
export const saveAsName = (prefix: string, n: number): string => `${prefix}_${n}`;
export const onFencedSaveAs = (t: Track, at: number, fromId: string | null): Track =>
  ({ ...t, count: t.count + 1, pending: { at, fromId, saving: false, saved: false } });
const cancelled = (p: Pending, v: TrackView) => !p.saving && !v.saving && !v.modal && !v.completed;
export const trackStep = (t: Track, v: TrackView): Track => {
  const p = t.pending;
  if (!p) return t;
  if (v.now - p.at > SAVE_AS_TRACK_MS || v.failed || cancelled(p, v)) return { ...t, pending: null };
  const next = { ...p, saving: p.saving || v.saving, saved: p.saved || v.completed !== null };
  if (!next.saved || v.urlId === null || v.urlId === p.fromId) return { ...t, pending: next };
  const created = t.created.includes(v.urlId) ? t.created : [...t.created, v.urlId];
  return { ...t, created, pending: null };
};

export type Saving = { phase: "idle" | "saving"; completed: Completed | null; failed: number };
export type SavingView = { now: number; saving: boolean; error: boolean; urlId: string | null; units: string[] | null };
export const savingStep = (s: Saving, v: SavingView): Saving => {
  if (v.saving) return { ...s, phase: "saving", completed: null };
  if (s.phase !== "saving") return { ...s, completed: null };
  if (v.error) return { phase: "idle", completed: null, failed: s.failed + 1 };
  return { ...s, phase: "idle", completed: { at: v.now, id: v.urlId, units: v.units } };
};

// INV_SAVE_ROUNDTRIP: Report Objects at the save vs after the next fresh page of the same object, once settled.
export type Roundtrip = { saved: { id: string | null; units: string[] | null } | null; check: { at: number; units: string[] | null; since: number | null } | null };
export type RoundtripView = { now: number; newPage: boolean; urlId: string | null; units: string[] | null };
const sameIds = (a: string | null, b: string | null) => a !== null && b !== null && a.toUpperCase() === b.toUpperCase();
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
const diffOf = (saved: string[], now: string[]): string | null => {
  const missing = saved.filter((x) => !now.includes(x));
  const extra = now.filter((x) => !saved.includes(x));
  if (!missing.length && !extra.length) return null;
  return `Report Objects after reopening differ from the save: missing [${missing.join(", ")}], extra [${extra.join(", ")}]`;
};
const done: Roundtrip = { saved: null, check: null };
const settle = (rt: Roundtrip, check: NonNullable<Roundtrip["check"]>, v: RoundtripView): [Roundtrip, string | null] => {
  if (v.units === null) return [rt, null];
  if (check.units === null || !sameSet(check.units, v.units)) return [{ ...rt, check: { ...check, units: v.units, since: v.now } }, null];
  if (check.since === null || v.now - check.since < ROUNDTRIP_STABLE_MS) return [rt, null];
  const saved = rt.saved?.units;
  return [done, saved ? diffOf(saved, v.units) : null];
};
export const roundtripStep = (rt: Roundtrip, v: RoundtripView): [Roundtrip, string | null] => {
  if (!rt.saved) return [rt, null];
  if (v.newPage && sameIds(v.urlId, rt.saved.id)) return [{ ...rt, check: { at: v.now, units: null, since: null } }, null];
  const check = rt.check;
  if (!check) return [rt, null];
  if (v.now - check.at > ROUNDTRIP_GIVE_UP_MS) return [done, null];
  if (!sameIds(v.urlId, rt.saved.id)) return [{ ...rt, check: null }, null];
  return settle(rt, check, v);
};

// All of it per state: completion, the created ids, the round trip.
export type Save = { saving: Saving; track: Track; roundtrip: Roundtrip };
export type SaveView = SavingView & { newPage: boolean; modal?: boolean };
export const freshSave = (): Save => ({ saving: { phase: "idle", completed: null, failed: 0 }, track: freshTrack(), roundtrip: done });
const armed = (rt: Roundtrip, c: Completed | null): Roundtrip => (c ? { saved: { id: c.id, units: c.units }, check: null } : rt);
// A Save As moves the URL to the new id: the round trip follows it.
const followNew = (rt: Roundtrip, before: Track, after: Track): Roundtrip => {
  const added = after.created.find((id) => !before.created.includes(id));
  if (!added || !rt.saved || !before.pending || !sameIds(rt.saved.id, before.pending.fromId)) return rt;
  return { ...rt, saved: { ...rt.saved, id: added } };
};
export const saveStep = (s: Save, v: SaveView): [Save, string | null] => {
  const saving = savingStep(s.saving, v);
  const track = trackStep(s.track, { now: v.now, urlId: v.urlId, modal: v.modal === true, saving: v.saving, completed: saving.completed, failed: saving.failed > s.saving.failed });
  const [roundtrip, violation] = roundtripStep(followNew(armed(s.roundtrip, saving.completed), s.track, track), v);
  return [{ saving, track, roundtrip }, violation];
};

// INV_SAVED_CLEAN: a title-bar Close right after a completed save, with no change since, must not ask to save.
// close: the Close askRules recorded (clean = saved and unchanged at the press); saveDialog: the question is up now.
export const savedCleanViolation = (close: { at: number; dirty: boolean; asked: boolean; clean?: boolean } | null, saveDialog: boolean): string | null =>
  close && close.clean && !close.asked && saveDialog ? "Close asked to save right after a completed save with no change since" : null;
