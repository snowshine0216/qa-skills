// Pure ISO-date (YYYY-MM-DD) helpers in UTC, so results never depend on the viewer's timezone.
const DAY_MS = 86400000;
const toTime = (iso) => Date.parse(`${iso}T00:00:00Z`);

export const addDays = (iso, days) => new Date(toTime(iso) + days * DAY_MS).toISOString().slice(0, 10);

export const daysBetween = (from, to) => Math.round((toTime(to) - toTime(from)) / DAY_MS);

export const weekStart = (iso) => addDays(iso, -((new Date(toTime(iso)).getUTCDay() + 6) % 7));

export const maxDate = (a, b) => (a > b ? a : b);

export const isIsoDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '') && !Number.isNaN(toTime(value));
