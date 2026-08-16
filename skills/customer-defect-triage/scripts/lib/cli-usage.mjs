export const USAGE = `Usage: customer-defect-triage <command> [options]

Commands:
  ingest --fixture <path> --output-dir <dir>  Normalize and sanitize a Jira fixture
  rebuild-source --from-policy customer-defect-source-v1 --to-policy customer-defect-source-v2 --fixture <path> --output-dir <dir>
  reconcile --keys <CSV> --output-dir <dir>  Compare persisted metadata with live Jira
  review-source-approvals --support-allowlist <path> --support-approval <path> --case-status-decision <path> --approved-by <name> --output-dir <dir>
  verify-source-approvals --support-allowlist <path> --support-approval <path> --case-status-decision <path> --output-dir <dir>
  verify-source-policy-contract --vitest-json <path> --output-dir <dir>
  write-gate --stage <N> --automated <CSV> --eyeball <CSV> --decision green --approved-by <name>
  require-gate --stage <positive-integer> [--promotion-seal <stage-1/seal.json>]  Validate a completed stage gate
  capture-stage-promotion --stage 1 --gate-root <dir> --gate-commit <oid> --squash-commit <oid> --handoff-commit <oid> --bootstrap-commit <oid> --output-dir <dir>
  verify-stage-promotion --closure <path> --current-head <oid> --output <path>
  review-stage-promotion --closure <path> --verification <path> --approved-by <name> --output <path>
  research-owner-history | review-owner-roster | adjudicate-owner-ground-truth | freeze-owner-evaluation
  verify-real-owner-evaluation | verify-real-ranking-decisions | evaluate-proposals
  reconcile-proposal-metrics | verify-proposal-budgets | review-owner-ground-truth | render-proposal-evaluation
  replay-closures --fixture <path> --output-dir <dir>
  sync-knowledge --issue <key> --closure-revision <sha256> --output-dir <dir>
  review-operator-directory --directory <path> --approval <path> --approved-by xuyin
  verify-operator-directory --directory <path> --approval <path> --fixture <path> --output-dir <dir>
  replay-assignment-commands --fixture <path> --output-dir <dir>
  replay-notifications --fixture <path> --output-dir <dir>
  serve [--host 0.0.0.0] [--port 4319] [--output-dir <dir>] [--projection <path>]
  write-stage-6-browser-manifest --exact-commit <oid> --exact-tree <oid> --playwright-report <path> --accessibility-report <path> --capture-dir <dir> --output <path>
  render-stage-6-review --playwright-dir <dir> --mutation-report <path> --delivery-report <path> --output-dir <dir>
  run-once [--resume] [--output-dir <dir>]
  verify-operations --fixture <path> --jenkins-config <path> --launchd-plist <path> --output-dir <dir>
  verify-production-delivery --fixture <path> --timezone Asia/Shanghai --output-dir <dir>
  verify-completeness-order --fixture <path> --output-dir <dir>
  verify-retention --fixture <path> --output-dir <dir>
  simulate-rollout --fixture <path> --support-approval <path> --roster-approval <path> --operator-approval <path> --output-dir <dir>
  capture-real-rollout-phase | review-real-rollout-phase | rehearse-real-rollback | review-real-rollback
  approve-real-cutover | verify-real-rollout | render-rollout-dossier
  help                                     Show this help
`
