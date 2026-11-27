// Pure reading for INV_ASK (T3.3, catalog F2/F4/F8; model: an unsaved change makes Close ask the save question;
// BCIN-10868 and BCIN-10888 break it: Close after an accepted removal gives no prompt and the removal is lost).
// A change is a 2xx template update (PUT api/model/reports/<id>: a report-mode removal or add) the page sent at least
// OPEN_SETTLE_MS after the editor session began. Manipulations alone do not count: a page-by pick, a sort, Resume,
// Undo and Re-Execute all go through POST .../manipulations, and whether each marks the report unsaved is not known
// (run r2-F4-10888 read a page-by pick as a change). A new page on the editor (a Reload opens a fresh instance)
// starts a fresh session (that run carried 8 and 10 changes across a Reload). Undo/Redo, Re-Execute and Re-Prompt
// make the state unknown (onUncertain): no reading until the next editor session.
// No imports, no DOM: ask.ts runs these in the page (state in sessionStorage); vitest tests them.

type Req = { id: number; at: number; method: string; path: string; status: number | null };
// clean: a completed save (onSaved, X4 save fence) and no change since, at the press (INV_SAVED_CLEAN, saveRules.ts).
export type Close = { at: number; dirty: boolean; asked: boolean; clean: boolean };
// savedAt: the last completed save in this editor session; template updates at or before it are not changes.
export type Ask = { session: number | null; changeIds: number[]; uncertain: string | null; close: Close | null; savedAt: number | null };
export type AskView = { now: number; onEdit: boolean; saveDialog: boolean; newPage: boolean; requests: Req[] };

export const OPEN_SETTLE_MS = 5000;
// A Close with no save question and no navigation for this long did nothing (blocked, or a missed click).
export const ASK_GIVE_UP_MS = 15000;
const KEEP_IDS = 60;

export const freshAsk = (): Ask => ({ session: null, changeIds: [], uncertain: null, close: null, savedAt: null });

const isChange = (r: Req) => r.status !== null && r.status >= 200 && r.status < 300
  && r.method === "PUT" && /\/api\/model\/reports\/<id>$/.test(r.path);

const counted = (ask: Ask, requests: Req[], session: number): number[] => {
  const after = (r: Req) => r.at >= session + OPEN_SETTLE_MS && (ask.savedAt === null || r.at > ask.savedAt);
  const fresh = requests.filter((r) => after(r) && isChange(r) && !ask.changeIds.includes(r.id)).map((r) => r.id);
  return [...ask.changeIds, ...fresh].slice(-KEEP_IDS);
};

// The title-bar Close was pressed on the editor (ask.ts listener).
export const onClose = (ask: Ask, at: number): Ask => {
  const unchanged = ask.changeIds.length === 0 && ask.uncertain === null;
  return { ...ask, close: { at, dirty: ask.changeIds.length > 0 && ask.uncertain === null, asked: false, clean: unchanged && ask.savedAt !== null } };
};
// A save completed (save.ts, saveRules.ts savingStep): nothing is unsaved any more.
export const onSaved = (ask: Ask, at: number): Ask => ({ ...ask, changeIds: [], uncertain: null, savedAt: at });
export const onUncertain = (ask: Ask, label: string): Ask => ({ ...ask, uncertain: ask.uncertain ?? label });

const nextClose = (close: Close | null, v: AskView): Close | null => {
  if (!close) return null;
  if (v.saveDialog) return { ...close, asked: true };
  if (close.asked) return null; // the question came and went (Cancel), still on the editor
  return v.now - close.at > ASK_GIVE_UP_MS ? null : close;
};

// One state: [the next Ask, the violation or null]. Leaving the editor ends the session (and reads a pending Close).
export const askState = (ask: Ask, v: AskView): [Ask, string | null] => {
  if (!v.onEdit) {
    const c = ask.close;
    const missed = c !== null && c.dirty && !c.asked && !v.saveDialog;
    return [freshAsk(), missed ? `Close left the editor with no save question after ${ask.changeIds.length} unsaved changes` : null];
  }
  if (v.newPage) return [{ ...freshAsk(), session: v.now }, null];
  const session = ask.session ?? v.now;
  return [{ ...ask, session, changeIds: counted(ask, v.requests, session), close: nextClose(ask.close, v) }, null];
};
