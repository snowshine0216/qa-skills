// The read-only note for a LAN viewer of `serve --public` (owner 2026-11-18). Pure.
// access: the GET /api/access body { readOnly, public }, or null when it could not be read.
export const readOnlyNote = (access) => (access?.readOnly
  ? 'Read-only view. Refresh, answers to Needs your input and schedule changes are taken only on the machine that runs the scorecard.'
  : '');
