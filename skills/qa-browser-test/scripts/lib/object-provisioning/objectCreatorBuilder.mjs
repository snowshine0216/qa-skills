import { join } from 'node:path'
import { buildPreamble } from '../browser-session/strategyTestPreamble.mjs'
import { objectContainerDir, unitResultPath, unitUsagePath, unitScreenshotsDir } from '../unit-commit/unitContainer.mjs'
import { screenshotBlock } from '../scenario-execution/unitPromptBlocks.mjs'
import { deriveSessionName } from '../browser-session/sessionName.mjs'
import { buildSessionBootstrapBlock, BROWSER_UNIT_REQUIRED_ENV } from '../browser-session/sessionBootstrap.mjs'
import { ERROR_CODES } from '../defect-detection/errorCodes.mjs'

export function buildObjectCreatorPrompt(obj, runDir, opts = {}) {
  const { strategyTestRunDir, headless = true } = opts
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildObjectCreatorPrompt: strategyTestRunDir is required')
  }
  const preamble = buildPreamble({ runDir: strategyTestRunDir })
  const containerDir = objectContainerDir(runDir, obj.name)
  const outputFile = unitResultPath(containerDir)
  const objectsToCreatePath = join(runDir, 'objects_to_create.json')
  const envJson = JSON.stringify(obj.env_info || {}, null, 2)

  return `You are a test object creator. Create the object described below in the target application and write the result to the specified output file.

${preamble}

${buildSessionBootstrapBlock({ headless })}
## Object to Create

**Name:** ${obj.name}
**Type:** ${obj.object_type}
**Target Location:** ${obj.target_location}

## Creation Steps

${obj.creation_steps}

## Purpose

${obj.when_to_use || 'Required for test execution.'}

## Environment

\`\`\`json
${envJson}
\`\`\`

## Bookkeeping target

- Objects manifest: ${objectsToCreatePath}
- Output file (write your result here): ${outputFile}

${screenshotBlock()}

## Result format

On success, write JSON like:

\`\`\`json
{
  "object_name": "${obj.name}",
  "status": "created",
  "location": "<actual location or ID>",
  "started_at": "<ISO-8601>",
  "completed_at": "<ISO-8601>"
}
\`\`\`

Allowed values for \`errors[].code\` — choose EXACTLY ONE per error:
${ERROR_CODES.map(c => `- \`${c}\``).join('\n')}

Put the specific human detail (widget name, operation name, exact symptom) in the \`detail\` field, NOT in \`code\`.

On partial success (e.g., container created but components failed), write:

\`\`\`json
{
  "object_name": "${obj.name}",
  "status": "partial",
  "errors": [
    {
      "component": "<which component>",
      "code": "OPERATION_ABSENT",
      "detail": "Save button absent after panel creation",
      "message": "<short reason>",
      "screenshot": "objects/${obj.name}/screenshots/NNN-<slug>.png",
      "captured_at": "<ISO-8601>"
    }
  ],
  "started_at": "<ISO-8601>",
  "completed_at": "<ISO-8601>"
}
\`\`\`

On failure, use \`"status": "failed"\` with the same \`errors[]\` shape.
`
}

export function buildObjectCreatorRequest(obj, runDir, index, opts = {}) {
  const prompt = buildObjectCreatorPrompt(obj, runDir, opts)
  const containerDir = objectContainerDir(runDir, obj.name)
  return {
    openclaw: {
      agentName: 'qa-object-creator',
      args: {
        label: `create-object-${index + 1}-${obj.name}`,
        task: prompt,
        output_file: unitResultPath(containerDir),
        output_format: 'json',
      },
      env: {
        QA_BROWSER_SCREENSHOT_DIR: unitScreenshotsDir(containerDir),
        QA_BROWSER_USAGE_PATH: unitUsagePath(containerDir),
        QA_BROWSER_UNIT_ID: obj.name,
        QA_BROWSER_PW_SESSION: deriveSessionName(runDir),
      },
      requires_env: BROWSER_UNIT_REQUIRED_ENV,
    },
  }
}

// Pure: build a "build one page into DB1" prompt for the matrix (sub-object-v1) path.
// Multi-object, containment-ordered, single shared DB1 authoring session. Distinct from
// the legacy per-object buildObjectCreatorPrompt, which is unchanged.
export function buildPageBuilderPrompt(pageUnit, model, runDir, opts = {}) {
  const { strategyTestRunDir, headless = true } = opts
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildPageBuilderPrompt: strategyTestRunDir is required')
  }
  const preamble = buildPreamble({ runDir: strategyTestRunDir })
  const containerDir = objectContainerDir(runDir, pageUnit.pageId)
  const outputFile = unitResultPath(containerDir)
  const dash = model.dashboard
  const objectLines = pageUnit.objects.map((o, i) => {
    const parent = o.parent ? `parent=${o.parent}` : 'parent=(page root)'
    const bind = o.targets?.length ? ` targets=[${o.targets.join(', ')}]`
      : o.members?.length ? ` members=[${o.members.join(', ')}]` : ''
    return `${i + 1}. ${o.id} — "${o.name}" (type=${o.type}${o.kind ? `, kind=${o.kind}` : ''}, ${parent}, status=${o.status})${bind}\n   notes: ${o.notes || ''}`
  }).join('\n')

  return `You are a test object creator working on ONE page of a single test-bench dashboard.

${preamble}

${buildSessionBootstrapBlock({ headless })}
## Dashboard (shared session)

**Name:** ${dash.name} (id ${dash.id})
**Target Location:** ${dash.target_location}

Open or CONTINUE the existing ${dash.name} authoring session (do NOT create a second dashboard).

## Page to build

**Page:** ${pageUnit.pageId} — ${pageUnit.label}
**Placement:** ${pageUnit.placement}   **Layout:** ${pageUnit.layout}
**Operations this page will be tested with (Stage 6):** ${pageUnit.operations.join(', ')}

Ensure page ${pageUnit.pageId} exists at the right placement and layout. If layout is \`freeform-layout\`, set the page/panel to free-form per the strategy-test layout-modes recipe.

## Objects to build — IN BUILD ORDER (containers before contents; containment order honors \`parent\`)

${objectLines}

For each object, follow the strategy-test recipe for its \`kind\`. Build it INSIDE its \`parent\` (the dashboard ${dash.id}, a panel-stack, an information window, or a group). Bind \`targets\` (selector → viz) and \`members\` (group contents) as listed. Objects already \`created:true\` are done — skip them.

After all objects on this page are built, SAVE the dashboard.

## Bookkeeping target

- Objects manifest: ${join(runDir, 'objects_to_create.json')}
- Output file (write your result here): ${outputFile}

${screenshotBlock()}

## Result format

Write JSON listing each object's outcome:

\`\`\`json
{
  "page_id": "${pageUnit.pageId}",
  "status": "created" | "partial" | "failed",
  "objects": [
    { "id": "<object id>", "status": "created" | "partial" | "failed", "errors": [] }
  ],
  "started_at": "<ISO-8601>",
  "completed_at": "<ISO-8601>"
}
\`\`\`

Mark the page \`partial\` if any object failed; record per-object errors with the \`{ component, code, detail, message, screenshot, captured_at }\` shape where \`code\` is one of: ${ERROR_CODES.join(', ')}. Put the specific symptom in \`detail\`. Failed objects keep \`created:false\` for resume.
`
}

export function buildPageBuilderRequest(pageUnit, model, runDir, index, opts = {}) {
  const prompt = buildPageBuilderPrompt(pageUnit, model, runDir, opts)
  const containerDir = objectContainerDir(runDir, pageUnit.pageId)
  return {
    openclaw: {
      agentName: 'qa-object-creator',
      args: {
        label: `build-page-${index + 1}-${pageUnit.pageId}`,
        task: prompt,
        output_file: unitResultPath(containerDir),
        output_format: 'json',
      },
      env: {
        QA_BROWSER_SCREENSHOT_DIR: unitScreenshotsDir(containerDir),
        QA_BROWSER_USAGE_PATH: unitUsagePath(containerDir),
        QA_BROWSER_UNIT_ID: pageUnit.pageId,
        QA_BROWSER_PW_SESSION: deriveSessionName(runDir),
      },
      requires_env: BROWSER_UNIT_REQUIRED_ENV,
    },
  }
}
