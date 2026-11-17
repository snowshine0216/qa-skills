// Automation review "By pipeline" drill-down: pipeline → Jenkins job → TC. SAMPLE data.
// A pipeline is a daily report family (Afternoon, Report Editor); jobs are Jenkins jobs.
const tc = (id, day, call, hand, link, outcome, tone) => ({ id, day, call, hand, link, outcome, tone });

export const pipelines = [
  {
    name: 'Afternoon (LibraryWeb · LibraryHome)',
    units: 612, triaged: [606, 612], prodPrecision: [38, 92], handConclusive: [31, 40], fixSuccess: [15, 52], usd: 98.4,
    jobs: [
      {
        name: 'LibraryHome_FolderLevelSharing', units: 41, triaged: [41, 41], prodPrecision: [2, 5], handConclusive: [4, 4], fixSuccess: [1, 5], usd: 23.0,
        tcs: [
          tc('BCDA-10101_4', '2026-10-27', 'script', '—', 'PR #25302', 'Fix merged, re-failed', 'fail'),
          tc('BCDA-10101_5', '2026-10-27', 'script', '—', 'PR #25302', 'Fix held 14 days', 'ok'),
          tc('BCDA-10101_6', '2026-10-28', 'possible prod', 'hand FAIL · product', 'BCDA-12051', 'Defect real', 'ok'),
        ],
      },
      {
        name: 'LibraryWeb_CustomApp_Multijob', units: 96, triaged: [96, 96], prodPrecision: [6, 15], handConclusive: [5, 7], fixSuccess: [3, 9], usd: 17.6,
        tcs: [
          tc('TC86625_05', '2026-10-26', 'possible prod', 'hand PASS', '—', 'False prod call', 'fail'),
          tc('TC86625_07', '2026-10-26', 'env', '—', '—', 'Green next run', 'ok'),
        ],
      },
      {
        name: 'Snapshots_Blade', units: 38, triaged: [38, 38], prodPrecision: [1, 2], handConclusive: [2, 3], fixSuccess: [0, 1], usd: 4.9,
        tcs: [tc('TC96178_06', '2026-11-16', 'script', '—', 'fix in progress', 'Pending', 'pending')],
      },
    ],
  },
  {
    name: 'Report Editor',
    units: 407, triaged: [379, 383], prodPrecision: [26, 57], handConclusive: [18, 23], fixSuccess: [11, 47], usd: 79.7,
    jobs: [
      {
        name: 'LibraryWeb_Report_Theme', units: 74, triaged: [74, 74], prodPrecision: [7, 8], handConclusive: [6, 7], fixSuccess: [3, 6], usd: 21.4,
        tcs: [
          tc('BCIN-9416_12', '2026-10-30', 'possible prod', 'skipped: known product issue', 'BCIN-9416', 'Correct prod call', 'ok'),
          tc('BCIN-9416_13', '2026-10-30', 'possible prod', 'skipped: known product issue', 'BCIN-9416', 'Correct prod call', 'ok'),
        ],
      },
      {
        name: 'LibraryWeb_Report_UndoRedo', units: 51, triaged: [51, 51], prodPrecision: [3, 9], handConclusive: [5, 6], fixSuccess: [2, 5], usd: 14.9,
        tcs: [tc('BCIN-9445_05', '2026-11-16', 'script', '—', 'fix in progress', 'Pending', 'pending')],
      },
    ],
  },
];
