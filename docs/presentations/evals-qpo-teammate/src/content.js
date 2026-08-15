const freezeRecords = (records) => Object.freeze(
  records.map((record) => Object.freeze({ ...record })),
);

export const SLIDES = freezeRecords([
  { id: 'from-runs-to-reliable-decisions', title: 'From Runs to Reliable Decisions' },
  { id: 'todays-route', title: 'Today’s Route' },
  { id: 'why-we-built-this', title: 'Why We Built This' },
  { id: 'observation-loop', title: 'The Observation Loop' },
  { id: 'run-trace', title: 'Run Trace: What Happened?' },
  { id: 'check-a-run', title: 'How to Check a Run' },
  { id: 'knowledge-ops', title: 'Knowledge Ops: What Do We Know?' },
  { id: 'check-knowledge', title: 'How to Check Knowledge' },
  { id: 'analyze-a-result', title: 'How to Analyze a Result' },
  { id: 'evals-product-discipline', title: 'Evals as a Product Discipline' },
  { id: 'measure-the-judge', title: 'LLM-as-a-Judge: Measure the Judge' },
  { id: 'qpo-current-workflow', title: 'QPO: Why the Current Workflow Exists' },
  { id: 'consolidated-leaderboard', title: 'Consolidated Leaderboard' },
  { id: 'simplification-lessons', title: 'What Each Simplification Taught Us' },
  { id: 'v5-reference-candidate', title: 'Why Dynamic Template v5 Is the Reference Candidate' },
  { id: 'per-document-model-comparison', title: 'Per-Document DeepSeek Pro + Grok 4.6' },
  { id: 'deepseek-harness-analogy', title: 'DeepSeek Harness: The Organizing Analogy' },
  { id: 'practical-team-workflow', title: 'A Practical Team Workflow' },
  { id: 'takeaways', title: 'Takeaways and Discussion' },
]);

export const LEADERBOARD_ROWS = freezeRecords([
  {
    candidate: 'Production control',
    coverage: '100% reference',
    quality: '97/100',
    calls: '20',
    runtime: '1h 59m 25s',
    tokens: '60,049',
    status: 'Official control',
  },
  {
    candidate: 'Dynamic template v5',
    coverage: '72.12% median',
    quality: '85/100',
    calls: '4',
    runtime: '31m 02.675s',
    tokens: '31,597 median',
    status: 'Reference candidate',
  },
  {
    candidate: 'Static S4 v6',
    coverage: '56.60%',
    quality: '52.94/100',
    calls: '4 generation + 2 evaluation',
    runtime: '56m 12.656s',
    tokens: '75,009 median',
    status: 'Simplified candidate',
  },
  {
    candidate: 'Dynamic ablation v4',
    coverage: '48.98%',
    quality: '62/100',
    calls: '2',
    runtime: '7m 20s',
    tokens: 'Unmeasured',
    status: 'Ablation',
  },
  {
    candidate: 'Template-only',
    coverage: '46.10%',
    quality: '55/100',
    calls: '1',
    runtime: '5m 37s',
    tokens: 'Unmeasured',
    status: 'Title gate failed',
  },
]);

export const REQUIRED_LINKS = freezeRecords([
  { label: 'Run Trace', url: 'http://127.0.0.1:4317/' },
  { label: 'Knowledge Ops Console', url: 'http://127.0.0.1:4319/' },
  { label: 'LLM Evals FAQ', url: 'https://hamel.dev/blog/posts/evals-faq/' },
  { label: 'Using LLM-as-a-Judge For Evaluation', url: 'https://hamel.dev/blog/posts/llm-judge/' },
  { label: '从0到1带你速通 DeepSeek Harness', url: 'https://mp.weixin.qq.com/s/xkC1aenHFNSH2BxyzLDfcA' },
]);

export const QPO_RESULT_ROOTS = Object.freeze([
  'output/qa-plan-orchestrator-static-streamlined-v6',
  'output/qa-plan-orchestrator-ablation-v4',
  'output/qa-plan-orchestrator-dynamic-template-v5',
]);

export const EVIDENCE_LABELS = Object.freeze([
  'Measured evidence',
  'Derived statistic',
  'Provisional judgment',
  'Proposed experiment',
  'External source',
  'Operational guidance',
]);
