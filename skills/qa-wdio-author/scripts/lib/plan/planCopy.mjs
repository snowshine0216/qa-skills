// PURE: standing-schema prose that does not interpolate run inputs.
// Ticket 07 (skips), ticket 14 / prototype (tradeoffs, out of scope, CI identity).

export const SKIP_BULLETS = Object.freeze([
  'Data blade / scenario-15 Cube Folder Browsing — DatasetInfoWindow, not Recommendations item-info',
  'scenario-07, 10, 11, 14 — covered by the four description TCs as representatives',
  'scenario-46 — duplicate of 26',
  'Rename P0/P1 (scenario-18–25) — description-only tracer',
  'Persist-fail, session-expiry, 250/251, i18n, a11y, P2/P3 — not in Tracer suite',
])

export const TRADEOFF_BULLETS = Object.freeze([
  'Five TCs, not the 65-row QA plan — proving run is a Tracer suite',
  'Mixed object types (Dashboard / Report / Document), description only — not a 5×3 matrix',
  'Privilege hide is in the suite (`_05`); ineligible user already typed at `inputs`',
  'Failed/blocked QBT rows that are still in-scope still get TCs (`_05`)',
])

export const OUT_OF_SCOPE =
  'Non-Library: Authoring, Workstation, BI Web, History List, I-Server, iOS, Android. Library WDIO only.'

export const CI_IDENTITY =
  'Copied leaf job must store `ConfigFile=ItemInfo_Description.config.xml`, `Branch=m2021`, empty `tcList`. Proving-run trigger passes `Branch=BCED-5250-item-info-description`. `--ci-job` is the `ci_job` halt, not this file.'
