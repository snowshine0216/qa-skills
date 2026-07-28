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
    '- Every entry lists the consuming `scenarios` by their exact scenario TITLE, copied verbatim from the plan. The title IS the join key: the execution contract resolves a scenario\'s fixture by looking its title up in this array. There is no scenario-id registry — NEVER invent ids like `scenario-01`, `scenario-NN`, or any other synthetic key; every one of them resolves to nothing and leaves the scenario `fixture_binding: "unbound"`, which refuses promotion.',
    '- `created` is always `false`; `env_info` is always `{}` for strategy objects.',
    '- Most scenarios do NOT name a fixture in their own text — they inherit one through a `From Common Setup CS-N` reference (e.g. `From Common Setup CS-2`). Follow that reference to the Common Setup block, read the fixture it establishes, and list the scenario\'s title under THAT fixture. A scenario that names no fixture directly is still a consumer of the fixture its Common Setup creates.',
    '- Binding reaches the execution contract through `strategy_objects` ONLY. Entries under `environment_prerequisites` are not consulted when a scenario\'s fixture is resolved, so a P0/P1 scenario whose only listed dependency is an environment prerequisite stays `unbound`.',
    '- That is not licence to reclassify: an account, an environment, or a build stays where the typing rule above puts it, even when leaving it there leaves a scenario unbound. What it means is that a P0/P1 scenario which ALSO depends on a real platform object must have that object listed as a fixture, with the scenario\'s title on it.',
    '- Only include items the plan actually references — do not invent extras. Empty arrays are valid.',
    '- Bind a creation/execution route only when authorability is verified by evidence; otherwise mark the entry `feasibility: "unverified"` with a `remediation` note — never fabricate test data that cannot exist.',
    `- Write ONLY valid JSON to ${outputPath} — no markdown, no commentary.`,
    '',
    'At the very end of your response message (not the JSON file), append a `## Usage` section with token counts (record 0 if unavailable).',
  ].join('\n')
  return base + buildInventorySeedBlock(inventoryMatches)
}
