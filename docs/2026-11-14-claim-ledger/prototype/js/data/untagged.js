// Automation review → Defect filing: AI-claimed defects still unlinked after the TC join.
// Keys, dates and status are REAL (ledger + read-only survey, 2026-11-16); only TC ids were kept.
const row = (key, created, status, resolution, tcNotFound = '') => ({ key, created, status, resolution, tcNotFound });

export const untagged = [
  row('BCIN-10818', '2026-11-15', 'To Do', ''),
  row('BCIN-10817', '2026-11-15', 'To Do', ''),
  row('BCIN-10816', '2026-11-15', 'To Do', ''),
  row('BCIN-10776', '2026-11-13', 'Done', 'Will Not Fix'),
  row('BCIN-10705', '2026-11-10', 'Done', 'Done', 'BCIN-10482_16'),
  row('BCED-7905', '2026-11-10', 'Done', 'Done'),
  row('BCIN-10667', '2026-11-06', 'Done', 'Will Not Fix'),
  row('BCIN-10664', '2026-11-06', 'Done', 'Done'),
  row('BCIN-10663', '2026-11-06', 'Done', 'Done'),
  row('BCIN-10662', '2026-11-06', 'Done', 'Done'),
  row('BCIN-10502', '2026-10-27', 'Done', 'Will Not Fix'),
  row('BCIN-10475', '2026-10-26', 'Done', 'Done'),
  row('BCFR-6617', '2026-10-25', 'In Progress', ''),
  row('BCIN-10454', '2026-10-25', 'Done', 'Done'),
  row('BCIN-10453', '2026-10-25', 'Done', 'Done'),
  row('BCIN-10452', '2026-10-25', 'Done', 'Done'),
  row('BCIN-10451', '2026-10-24', 'Done', 'Done'),
  row('BCIN-10445', '2026-10-24', 'Done', 'Will Not Fix'),
  row('BCDA-12032', '2026-10-15', 'Done', 'Done'),
  row('BCIN-10259', '2026-10-15', 'Done', 'Done'),
  row('CGWS-9808', '2026-10-15', 'Done', 'Done'),
];
