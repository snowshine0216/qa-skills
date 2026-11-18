// Numbers after SPEC-nft-authentic, computed from the live ledger and output files on 2026-11-17.
// "before" is what the live page shows today, so the review can compare.
// Feature assignees use placeholders (Owner 1–3); the page shows Jira display names.

export const NFT_COUNTS = [
  { label: 'Features with an approved plan', value: 7, sub: 'BCIN-10482, BCIN-1140, BCIN-152, BCIN-6386, BCIN-9416, BCVE-11350, PILOT-1106' },
  { label: 'Features tested with qa-test-run', value: 4, sub: 'BCIN-10482, BCIN-1140, BCIN-6386, BCIN-9416' },
  { label: 'New-feature defects found by AI', value: 22, sub: 'ai-discovered · Regression = Found by new feature testing' },
  { label: 'New-feature defects leaked', value: 6, sub: 'confirmed escapes · plan 5 · run 1 · other 0', isNew: true, tone: 'fail' },
];

const rate = (id, label, k, n, extra = {}) => ({ id, label, k, n, pending: 0, ...extra });

export const NFT_SECTIONS = [
  {
    title: 'Test plan', who: 'qa-test-plan',
    tiles: [
      rate('plan.approved', 'Plans that reached approval', 10, 10, { pending: 2 }),
      rate('plan.coverage.recall', 'Expected scenarios the AI generated', 112, 139, { before: '52 / 52', change: 'adds BCIN-6386 (29/34) and BCVE-11350 (31/53, rebuilt freeze)' }),
      rate('plan.coverage.precision', 'Generated scenarios that were kept', 112, 116, { pending: 147, before: '52 / 52', change: 'bullet drafts now read' }),
    ],
  },
  {
    title: 'Test run', who: 'qa-test-run',
    tiles: [
      rate('run.detection.precision', 'Reported fails that were real', 1, 1, { pending: 7, before: 'nothing to measure · 8 pending', change: 'a finding takes its Jira defect’s verdict; 7 name no key yet' }),
      rate('run.detection.recall-observed', 'Defects the run caught (of those it could catch)', 16, 17, { before: '0 / 1 · 44 pending', change: 'per feature; missed = confirmed escape at run; no 30-day wait' }),
      rate('defect.precision', 'Run-filed defects confirmed real', 22, 22, { before: '20 / 20 · 2 pending', change: 'open defects count (real unless archived or Won’t Fix)' }),
    ],
  },
  {
    title: 'Escapes', who: 'Defects on features qa-test-run tested',
    tiles: [
      rate('escape.recall', 'Escape recall', 16, 22, { before: '11 / 17', change: 'an ai-discovered label now beats an old “rejected” answer' }),
      rate('escape.rate', 'Customer escapes', 0, 72, { lower: true, change: 'renamed from “escape rate”: customer escapes only' }),
    ],
  },
];

export const FEATURES = [
  { key: 'BCIN-9416', labels: ["26.11_Doc_Plan", "IServer_dependency", "Library_Report", "PRD_Filters"], summary: 'Allow to add filter as embedded in report filter, and replace report filter with shortcut', project: 'BCIN', release: '26.11', assignee: 'Owner 1', status: 'Done', plan: null, aiFound: 4, leaked: 6, recall: [4, 10], customer: [0, 17] },
  { key: 'BCIN-10482', labels: ["26.12_Doc_Plan", "PRD_Collaboration"], summary: 'Ability for user with the new "Moderator" privilege to purge collaboration comments', project: 'BCIN', release: '26.12', assignee: 'Owner 1', status: 'Validated', plan: null, aiFound: 8, leaked: 0, recall: [8, 8], customer: [0, 8] },
  { key: 'BCIN-1140', labels: ["26.12_Doc_Plan", "AndroidLibrarySupported", "App4Embedded", "BI", "BI_Q2_2024", "Dashboards", "Library_and_Dashboards", "PRD-Highlight", "PRD_Visualizations", "VizCTCtoContentCTC", "iOSLibrarySupported"], summary: 'Disable dashboard visualization-level interactivity for public facing applications', project: 'BCIN', release: '26.12', assignee: 'Owner 1', status: 'Validation In Progress', plan: null, aiFound: 4, leaked: 0, recall: [4, 4], customer: [0, 4] },
  { key: 'BCIN-6386', labels: ["Library_Report", "PRD_Reports"], summary: 'Enhancement Request - Ability to configure the default behavior for "x" button in the report editor', project: 'BCIN', release: '26.12', assignee: 'Owner 2', status: 'Ready For Validation', plan: [29, 34], aiFound: 0, leaked: 0, recall: null, customer: null },
  { key: 'BCVE-11350', labels: ["26.12_Doc_Plan", "26.12_exceptional", "IServer_dependency", "PRD_Distribution"], summary: 'Support report-level advanced PDF export options and plain text enclose setting', project: 'BCVE', release: '26.12', assignee: 'Owner 3', status: 'In Progress', plan: [31, 53], rebuilt: true, aiFound: 0, leaked: 0, recall: null, customer: null },
  { key: 'BCIN-152', labels: ["26.11_Doc_Plan", "BI_Q42026", "IServer_dependency", "LibraryOnboarding", "LibraryOnboardingWebToLibrary", "Library_Report", "Library_and_Dashboards", "PRD_Analyst_Workflows"], summary: '[Web Parity] Create derived elements from the report grid and from report objects', project: 'BCIN', release: '26.11', assignee: 'Owner 1', status: 'Done', plan: [52, 52], aiFound: 0, leaked: 0, recall: null, customer: [0, 27] },
];
