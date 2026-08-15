// PURE: Phase 7's deterministic write set — the final plan, wiki snapshot,
// and companions. Split out of phaseDeclaredIo.mjs for the module-size ratchet.
//
// phase7Finalization logs qa_plan_final.md as PHASE_7_COMPLETE; the rest are
// companions that same branch may write. Only the final plan is required —
// a wiki skip or omitted XMind/contract must not become a completeness miss.
import { join } from 'node:path'

const optional = (path) => ({ path, declared: false })

export function asDeclaredOutput(entry) {
  return typeof entry === 'string' ? { path: entry, declared: true } : entry
}

export function phase7DeclaredOutputs(featureId, runDir) {
  return [
    join(runDir, 'qa_plan_final.md'),
    optional(join(runDir, 'context', `wiki_article_${featureId}.md`)),
    optional(join(runDir, 'context', `finalization_record_${featureId}.md`)),
    optional(join(runDir, 'context', `final_plan_summary_${featureId}.md`)),
    optional(join(runDir, 'qa_plan_final.xmind')),
    optional(join(runDir, 'qa_plan_final.xmindmark')),
    optional(join(runDir, 'qa_execution_contract.json')),
    optional(join(runDir, 'objects_classifier_output.md')),
    optional(join(runDir, 'objects_to_create.json')),
    optional(join(runDir, 'refine_evidence_manifest.json')),
  ]
}
