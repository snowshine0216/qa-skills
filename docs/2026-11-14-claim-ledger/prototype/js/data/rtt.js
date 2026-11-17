// RTT verify (fix-confirmation): SAMPLE data. Cost needs the new fix-confirmation stamp (spec §3).
const rate = (id, label, k, n, extra = {}) => ({ id, label, kind: 'rate', k, n, pending: 0, state: 'ok', ...extra });

export const rtt = {
  id: 'rtt',
  name: 'RTT verify',
  blurb: 'AI verification of resolved defects (fix-confirmation): does a pass hold, and how often does it fall back to a human?',
  headline: ['verify.precision', 'verify.fallback', 'verify.coverage'],
  sections: [
    {
      title: 'Fix confirmation',
      who: 'fix-confirmation',
      metrics: [
        rate('verify.precision', 'AI passes not reopened in 30 days', 9, 10, { pending: 7 }),
        rate('verify.fallback', 'Verifications that fell back (ai-verify-block)', 4, 21, { guard: true, note: '= 1 − verify.decided' }),
        rate('verify.coverage', 'Resolved defects you own that AI verified', 26, 36),
      ],
    },
  ],
  skills: [
    { key: 'verify', skill: 'fix-confirmation', runtime: 'Claude Code', models: ['claude-sonnet-5'], sessions: 9, coverage: [8, 9], usd: 12.3, perSuccess: 0.72, perSuccessUnit: 'pass', perRun: 1.37, tokensPerSuccess: 640000, activePerRunMs: 610000, activePerSuccessMs: 780000, isNew: true },
  ],
  totals: { usd: 12.3, activeMs: 5490000, coverage: [8, 9], sharedFunction: { sessions: 0, usd: 0 } },
  turnaround: [
    { id: 'turnaround.verify', label: 'Defect resolved → AI verify label', median: 3.2, p75: 6.0, n: 17, unit: 'd' },
  ],
  breakdown: 'verified',
};
