export const STAGE2_COMMANDS = Object.freeze([
  'consolidate', 'evaluate-triage', 'verify-spawn-resume', 'prepare-real-observation-capture',
  'resume-real-observation-capture', 'verify-real-spawn-resume', 'review-real-spawn-resume', 'render-triage-review',
])
export const STAGE3_COMMANDS = Object.freeze(['replay-lifecycle', 'render-lifecycle-review'])
export const STAGE4_COMMANDS = Object.freeze([
  'research-owner-history', 'review-owner-roster', 'adjudicate-owner-ground-truth', 'freeze-owner-evaluation',
  'verify-real-owner-evaluation', 'verify-real-ranking-decisions', 'evaluate-proposals',
  'reconcile-proposal-metrics', 'verify-proposal-budgets', 'review-owner-ground-truth', 'render-proposal-evaluation',
])
export const STAGE5_COMMANDS = Object.freeze(['replay-closures', 'sync-knowledge'])
export const STAGE6_COMMANDS = Object.freeze([
  'review-operator-directory', 'verify-operator-directory', 'replay-assignment-commands',
  'write-stage-6-browser-manifest', 'render-stage-6-review', 'replay-notifications', 'serve',
])
export const STAGE7_COMMANDS = Object.freeze([
  'run-once', 'verify-operations', 'verify-production-delivery', 'verify-completeness-order',
  'verify-retention', 'simulate-rollout', 'capture-real-rollout-phase', 'review-real-rollout-phase',
  'rehearse-real-rollback', 'review-real-rollback', 'approve-real-cutover', 'verify-real-rollout',
  'render-rollout-dossier',
])
