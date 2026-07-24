import { buildInventorySeedBlock } from '../../../../lib/inventorySeedBlock.mjs'

// Run-specific qa-dep-classifier prompt. The agent definition owns the full
// schema; this repeats the contract for bridges that do not load that prompt.
export function buildDepClassifierPrompt({ planPath, outputPath, featureId, inventoryMatches = [], knowledgeContextPath = null }) {
  const base = [
    'Read the QA plan and emit the test-dependency manifest as a single JSON file.',
    '',
    `Feature ID: ${featureId}`,
    `Input plan (read this): ${planPath}`,
    `Output file (write valid JSON here): ${outputPath}`,
    ...(knowledgeContextPath ? [`Strategy-knowledge context (Phase 0 retrieval — consume if present; missing knowledge is non-fatal but must stay visible in remediation notes): ${knowledgeContextPath}`] : []),
    '',
    "Analyze the plan's `## Pre-Requisites` section and every scenario. Emit JSON with these arrays:",
    '- `standalone_files`: files scenarios import, upload, or read (csv, xlsx, txt, ...).',
    '- `strategy_objects`: platform objects that must exist before execution (reports, dashboards, applications, prompts, ...). Each carries `kind: "strategy_object"` and a `physical_base` — alias names describing the same physical object share one `physical_base` and resolve to ONE creation entry.',
    '- `environment_prerequisites`: typed non-object prerequisites (kind `account`, `environment`, `build`, `locale`, or `manual_tool`). Accounts/users, environments, and builds go here — NEVER in `strategy_objects`.',
    '',
    'Rules:',
    '- Use the fixture names declared in `## Pre-Requisites` verbatim as each object\'s `name`.',
    '- Every entry lists the consuming `scenarios` by id; `created` is always `false`; `env_info` is always `{}` for strategy objects.',
    '- Only include items the plan actually references — do not invent extras. Empty arrays are valid.',
    '- Bind a creation/execution route only when authorability is verified by evidence; otherwise mark the entry `feasibility: "unverified"` with a `remediation` note — never fabricate test data that cannot exist.',
    `- Write ONLY valid JSON to ${outputPath} — no markdown, no commentary.`,
    '',
    'At the very end of your response message (not the JSON file), append a `## Usage` section with token counts (record 0 if unavailable).',
  ].join('\n')
  return base + buildInventorySeedBlock(inventoryMatches)
}
