import { buildInventorySeedBlock } from '../../../../lib/inventorySeedBlock.mjs'
import { dirname, join } from 'node:path'

// Run-specific qa-dep-classifier prompt. The agent definition owns the full
// schema; this repeats the contract for bridges that do not load that prompt.
export function buildDepClassifierPrompt({ planPath, outputPath, featureId, inventoryMatches = [], knowledgeContextPath = null }) {
  const validationFeedbackPath = join(dirname(outputPath), 'classifier-validation-feedback.md')
  const base = [
    'Read the QA plan and emit the test-dependency manifest as a single JSON file.',
    '',
    `Feature ID: ${featureId}`,
    `Input plan (read this): ${planPath}`,
    `Output file (write valid JSON here): ${outputPath}`,
    `Retry feedback: if the file exists, read and address every item before writing: ${validationFeedbackPath}`,
    ...(knowledgeContextPath ? [`Strategy-knowledge context (Phase 0 retrieval — consume if present; missing knowledge is non-fatal but must stay visible in remediation notes): ${knowledgeContextPath}`] : []),
    '',
    "Analyze the plan's `## Pre-Requisites` section and every scenario. Emit JSON with these arrays:",
    '- `standalone_files`: files scenarios import, upload, or read (csv, xlsx, txt, ...).',
    '- `strategy_objects`: platform objects that must exist before execution (reports, dashboards, applications, prompts, ...). Each carries `kind: "strategy_object"` and a `physical_base` — alias names describing the same physical object share one `physical_base` and resolve to ONE creation entry.',
    '- `environment_prerequisites`: typed non-object prerequisites (kind `account`, `environment`, `build`, `locale`, or `manual_tool`). Accounts/users, environments, and builds go here — NEVER in `strategy_objects`.',
    '- `scenario_dependencies`: exactly one disposition for every scenario, keyed by `scenario` = the exact scenario TITLE. Each row has `status: "bound" | "none_required" | "unbound"` and `prerequisites: [{ "name", "kind" }]`.',
    '',
    'Rules:',
    '- Use the fixture names declared in `## Pre-Requisites` verbatim as each object\'s `name`.',
    '- Every prerequisite entry lists the consuming `scenarios` by their exact scenario TITLE, copied verbatim from the plan. The title IS the join key. There is no scenario-id registry — NEVER invent ids like `scenario-01`, `scenario-NN`, or any other synthetic key; every one of them resolves to nothing and leaves the scenario dependency `unbound`, which refuses P0/P1 promotion.',
    '- `created` is always `false`; `env_info` is always `{}` for strategy objects.',
    '- Most scenarios do NOT name a fixture in their own text — they inherit one through a `From Common Setup CS-N` reference (e.g. `From Common Setup CS-2`). Follow that reference to the Common Setup block, read the fixture it establishes, and list the scenario\'s title under THAT fixture. A scenario that names no fixture directly is still a consumer of the fixture its Common Setup creates.',
    '- A `bound` scenario_dependencies row references every real typed prerequisite it needs, whether the row lives in `strategy_objects` or `environment_prerequisites`. Every `{name, kind}` reference must resolve exactly.',
    '- Use `none_required` only when the scenario genuinely needs no additional object, account, environment, build, locale, or manual tool. Use `unbound` when the plan is ambiguous; never guess merely to pass finalization.',
    '- Typed prerequisite binding is not licence to reclassify: an account, environment, or build stays under `environment_prerequisites` and is referenced there by its real kind — NEVER in `strategy_objects`.',
    '- Only include items the plan actually references — do not invent extras. Empty arrays are valid.',
    '- Bind a creation/execution route only when authorability is verified by evidence; otherwise mark the entry `feasibility: "unverified"` with a `remediation` note — never fabricate test data that cannot exist.',
    `- Write ONLY valid JSON to ${outputPath} — no markdown, no commentary.`,
    '',
    'At the very end of your response message (not the JSON file), append a `## Usage` section with token counts (record 0 if unavailable).',
  ].join('\n')
  return base + buildInventorySeedBlock(inventoryMatches)
}
