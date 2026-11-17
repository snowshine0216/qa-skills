// RTT verify: the AI-verified defects themselves. SAMPLE data.
// result: pass (ai-verify-pass / legacy ai-fix-confirmation) or block (ai-verify-block = fell back).
const row = (key, resolved, verified, result, outcome, tone, reason = '') => ({ key, resolved, verified, result, outcome, tone, reason });

export const verified = [
  row('BCIN-10451', '2026-11-12', '2026-11-13', 'pass', 'Holding · 30-day window open', 'pending'),
  row('BCIN-10444', '2026-11-10', '2026-11-11', 'block', 'Fell back to a human', 'block', 'Environment missing the fix build'),
  row('BCIN-10421', '2026-11-03', '2026-11-04', 'pass', 'Holding · 30-day window open', 'pending'),
  row('BCGM-10273', '2026-10-30', '2026-11-02', 'block', 'Fell back to a human', 'block', 'Repro needs a customer dataset'),
  row('BCIN-10378', '2026-10-22', '2026-10-24', 'pass', 'Reopened within 30 days', 'fail'),
  row('BCDA-12183', '2026-10-24', '2026-10-27', 'pass', 'Held 30 days', 'ok'),
  row('BCDA-12051', '2026-10-15', '2026-10-17', 'pass', 'Held 30 days', 'ok'),
  row('BCIN-10366', '2026-10-13', '2026-10-15', 'pass', 'Held 30 days', 'ok'),
];
