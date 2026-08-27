import { buildPreamble } from '../browser-session/strategyTestPreamble.mjs'
import { attemptResultPath, objectContainerDir, unitResultPath, unitUsagePath } from '../unit-commit/unitContainer.mjs'
import { screenshotBlock } from '../scenario-execution/screenshotLocation.mjs'
import { deriveSessionName } from '../browser-session/sessionName.mjs'
import { BROWSER_UNIT_REQUIRED_ENV } from '../browser-session/sessionBootstrap.mjs'
import { buildCreatorBootstrap, resolvedCreatorOptions } from './objectCreatorBootstrap.mjs'
import { ERROR_CODES } from '../defect-detection/errorCodes.mjs'
import { hasFailedComponent } from './componentReadiness.mjs'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { stampDispatchAttempt } from '../dispatch-control/dispatchRequestIdentity.mjs'
import { screenshotHopPaths } from '../unit-commit/screenshotHop.mjs'
import { SESSION_OWNER_DIR } from '../browser-session/sessionOwnerDir.mjs'
// Shared retry scope for both single-object and matrix-page prompts.
function retryScopeLists(obj) {
  if (!hasFailedComponent(obj)) return null
  const components = obj.components
  const readyIds = components.filter((c) => c?.status === 'ready').map((c) => c.component_id)
  const failedComponents = components.filter((c) => c?.status === 'failed')
  const errorsByComponent = new Map((obj.errors || []).map((e) => [e.component, e]))
  const failedList = failedComponents.map((c) => {
    const err = errorsByComponent.get(c.component_id)
    const detail = err?.detail || err?.message || c.verification?.observed_value || 'no prior error detail recorded'
    return `${c.component_id} (prior error: ${detail})`
  }).join('; ')
  const readyList = readyIds.length > 0 ? readyIds.join(', ') : '(none)'
  return { readyList, failedList }
}
// Pure: the full retry-scope markdown section for the single-object prompt. '' when `obj`
// is not a retry (no failed components) — every existing (non-retry) prompt is byte-identical
// to before this fix.
function componentRetryScopeSection(obj) {
  const scope = retryScopeLists(obj)
  if (!scope) return ''
  return `
## Retry Scope — Component-Scoped (this is a RETRY)

This object was attempted before. Components already verified ready — DO NOT recreate: ${scope.readyList}.

Re-create and re-verify ONLY: ${scope.failedList}.

Leave every already-ready component's state untouched — your result MAY omit them entirely; the
commit step preserves their prior verification VERBATIM. Report \`components[]\` only for the
component(s) you actually re-verify this attempt.
`
}
// Condensed retry-scope note for one object inside a matrix per-page prompt — page granularity is retained (the whole page still
// redispatches), but each retryable object on the page names its own ready/failed scope.
function componentRetryScopeLine(obj) {
  const scope = retryScopeLists(obj)
  if (!scope) return ''
  return `RETRY — components already verified ready, DO NOT recreate: ${scope.readyList}. Re-create and re-verify ONLY: ${scope.failedList}.`
}
export function buildObjectCreatorPrompt(obj, runDir, opts = {}) {
  const { strategyTestRunDir, headless = true, sessionOwnerDir = SESSION_OWNER_DIR } = opts
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildObjectCreatorPrompt: strategyTestRunDir is required')
  }
  const preamble = buildPreamble({ runDir: strategyTestRunDir })
  const containerDir = objectContainerDir(runDir, obj.name)
  const outputFile = opts.outputFile ?? unitResultPath(containerDir)
  const envJson = JSON.stringify(obj.env_info || {}, null, 2)

  return `You are a test object creator. Create the object described below in the target application and write the result to the specified output file.

${preamble}

${buildCreatorBootstrap({ runDir, headless, credentials: opts.credentials, sessionName: opts.sessionName, sessionOwnerDir })}
## Object to Create

**Name:** ${obj.name}
**Type:** ${obj.object_type}
**Target Location:** ${obj.target_location}
${componentRetryScopeSection(obj)}
## Creation Steps

${obj.creation_steps}

## Purpose

${obj.when_to_use || 'Required for test execution.'}

## Environment

\`\`\`json
${envJson}
\`\`\`

## Bookkeeping target

- Output file (write your result here): ${outputFile}

${screenshotBlock(screenshotHopPaths({ sessionOwnerDir, runDir, kind: 'object', unitId: obj.name }))}

## Component Verification (live evidence required)

After creating the object, do NOT trust cached IDs, locations, or row/column counts alone —
for each verifiable component:

1. Re-open or re-read the created artifact LIVE in the application (never a value you cached during creation).
2. Read the actual field you are verifying directly from what is rendered (a title, a row count, a column header, etc.).
3. Capture a screenshot as \`evidence_ref\` and record a calendar-valid ISO-8601 \`verified_at\` timestamp.
4. Record the verification:

\`\`\`json
{
  "component_id": "<component>",
  "verified_field": "<field name you read>",
  "observed_value": "<what you actually observed>",
  "verified_at": "<ISO-8601, e.g. 2026-05-04T00:01:30Z>",
  "status": "ready" | "failed",
  "evidence_ref": "objects/${obj.name}/screenshots/NNN-<slug>.png"
}
\`\`\`

Cached IDs, locations, and row/column counts recorded WITHOUT this live re-verification step are
advisory only — they do NOT count toward object readiness and must never be reported inside
\`components[]\`.

## Result format

For an object with multiple verifiable components, write a \`components[]\` array — one entry per
component you LIVE-verified above:

\`\`\`json
{
  "object_name": "${obj.name}",
  "components": [
    {
      "component_id": "<component>",
      "status": "ready",
      "verification": {
        "component_id": "<component>",
        "verified_field": "<field name you read>",
        "observed_value": "<what you actually observed>",
        "verified_at": "<ISO-8601>",
        "status": "ready",
        "evidence_ref": "objects/${obj.name}/screenshots/NNN-<slug>.png"
      }
    }
  ],
  "started_at": "<ISO-8601>",
  "completed_at": "<ISO-8601>"
}
\`\`\`

Each component's own \`status\` MUST equal its \`verification.status\` (both \`"ready"\` or both
\`"failed"\`) — never report a component \`ready\` without matching live evidence.

For a SINGLE-component object, the legacy contract below remains the documented fallback — write
it exactly as before:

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
  const containerDir = objectContainerDir(runDir, obj.name)
  // Checklist 2 / Task 6 (fix A4): the dispatch generation this request represents — mirrors
  // scenarioRunner.mjs's buildScenarioManifest, whose `generation` field the orchestrator reads
  // back as `mark-scenario-dispatched --attempt <request.generation>` (see SKILL.md). Objects
  // previously had no per-unit generation fan-out and always booked `object_start` attempt 1
  // (eventsLogger.mjs's idempotency key then silently deduped every later dispatch onto that
  // same attempt) — a component-scoped retry needs a REAL, strictly-increasing attempt number
  // or the 3-attempt exhaustion budget (objectPendingSelection.mjs's isRetryableComponentFailure) can never
  // actually exhaust. Defaults to 1 (unchanged for a first/only dispatch).
  const generation = opts.generation ?? 1
  const outputFile = attemptResultPath(runDir, 'object', obj.name, generation)
  const sessionOwnerDir = opts.sessionOwnerDir ?? SESSION_OWNER_DIR
  const screenshotRoute = screenshotHopPaths({ sessionOwnerDir, runDir, kind: 'object', unitId: obj.name })
  const prompt = buildObjectCreatorPrompt(obj, runDir, resolvedCreatorOptions({ ...opts, outputFile, sessionOwnerDir }))
  const request = {
    ...buildDispatchRequest({
      agentName: 'qa-object-creator',
      args: {
        label: `create-object-${index + 1}-${obj.name}`,
        task: prompt,
        output_file: outputFile,
        output_format: 'json',
      },
      env: {
        QA_BROWSER_SCREENSHOT_DIR: screenshotRoute.writeDir,
        QA_BROWSER_USAGE_PATH: unitUsagePath(containerDir),
        QA_BROWSER_UNIT_ID: obj.name,
        QA_BROWSER_PW_SESSION: opts.sessionName ?? deriveSessionName(runDir),
      },
      requires_env: BROWSER_UNIT_REQUIRED_ENV,
    }),
    generation,
  }
  return stampDispatchAttempt(request, { kind: 'object', unitId: obj.name, generation, runDir })
}

// Pure: build a "build one page into DB1" prompt for the matrix (sub-object-v1) path.
// Multi-object, containment-ordered, single shared DB1 authoring session. Distinct from
// the legacy per-object buildObjectCreatorPrompt, which is unchanged.
export function buildPageBuilderPrompt(pageUnit, model, runDir, opts = {}) {
  const { strategyTestRunDir, headless = true, sessionOwnerDir = SESSION_OWNER_DIR } = opts
  if (typeof strategyTestRunDir !== 'string' || !strategyTestRunDir) {
    throw new Error('buildPageBuilderPrompt: strategyTestRunDir is required')
  }
  const preamble = buildPreamble({ runDir: strategyTestRunDir })
  const containerDir = objectContainerDir(runDir, pageUnit.pageId)
  const outputFile = opts.outputFile ?? unitResultPath(containerDir)
  const dash = model.dashboard
  const objectLines = pageUnit.objects.map((o, i) => {
    const parent = o.parent ? `parent=${o.parent}` : 'parent=(page root)'
    const bind = o.targets?.length ? ` targets=[${o.targets.join(', ')}]`
      : o.members?.length ? ` members=[${o.members.join(', ')}]` : ''
    // Checklist 2 / Task 6 (fix A4): page granularity is retained (the whole page still
    // redispatches when any object on it is not created:true), but a retryable object names
    // its own component scope so the subagent doesn't blindly redo ready work on this page.
    const retryLine = componentRetryScopeLine(o)
    const retrySuffix = retryLine ? `\n   ${retryLine}` : ''
    return `${i + 1}. ${o.id} — "${o.name}" (type=${o.type}${o.kind ? `, kind=${o.kind}` : ''}, ${parent}, status=${o.status})${bind}\n   notes: ${o.notes || ''}${retrySuffix}`
  }).join('\n')

  return `You are a test object creator working on ONE page of a single test-bench dashboard.

${preamble}

${buildCreatorBootstrap({ runDir, headless, credentials: opts.credentials, sessionName: opts.sessionName, sessionOwnerDir })}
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

- Output file (write your result here): ${outputFile}

${screenshotBlock(screenshotHopPaths({ sessionOwnerDir, runDir, kind: 'object', unitId: pageUnit.pageId }))}

## Component Verification (live evidence required, per object)

For each object above, after building it, do NOT trust cached IDs/locations alone: re-open or
re-read the object LIVE, read the actual field you are verifying from what is rendered, capture a
screenshot as \`evidence_ref\`, and record a verification \`{ component_id, verified_field,
observed_value, verified_at (calendar-valid ISO-8601), status: "ready" | "failed", evidence_ref }\`. Cached
values recorded WITHOUT this live re-check are advisory only — they do NOT count toward
readiness and must never be reported inside an object's \`components[]\`.

## Result format

Write JSON listing each object's outcome. For an object with multiple verifiable components,
give it a \`components[]\` array (same shape as the single-object contract); each component's own
\`status\` must equal its \`verification.status\`. An object with a single component may omit
\`components[]\` and use \`status\` alone (legacy fallback):

\`\`\`json
{
  "page_id": "${pageUnit.pageId}",
  "status": "created" | "partial" | "failed",
  "objects": [
    {
      "id": "<object id>",
      "status": "created" | "partial" | "failed",
      "components": [
        {
          "component_id": "<component>",
          "status": "ready",
          "verification": {
            "component_id": "<component>",
            "verified_field": "<field name you read>",
            "observed_value": "<what you actually observed>",
            "verified_at": "<ISO-8601>",
            "status": "ready",
            "evidence_ref": "objects/${pageUnit.pageId}/screenshots/NNN-<slug>.png"
          }
        }
      ],
      "errors": []
    }
  ],
  "started_at": "<ISO-8601>",
  "completed_at": "<ISO-8601>"
}
\`\`\`

Mark the page \`partial\` if any object failed; record per-object errors with the \`{ component, code, detail, message, screenshot, captured_at }\` shape where \`code\` is one of: ${ERROR_CODES.join(', ')}. Put the specific symptom in \`detail\`. Failed objects keep \`created:false\` for resume.
`
}

export function buildPageBuilderRequest(pageUnit, model, runDir, index, opts = {}) {
  const sessionOwnerDir = opts.sessionOwnerDir ?? SESSION_OWNER_DIR
  const generation = opts.generation ?? 1
  const screenshotRoute = screenshotHopPaths({ sessionOwnerDir, runDir,
    kind: 'object', unitId: pageUnit.pageId })
  const containerDir = objectContainerDir(runDir, pageUnit.pageId)
  const outputFile = attemptResultPath(runDir, 'object', pageUnit.pageId, generation)
  const prompt = buildPageBuilderPrompt(pageUnit, model, runDir,
    resolvedCreatorOptions({ ...opts, sessionOwnerDir, outputFile }))
  return stampDispatchAttempt({ ...buildDispatchRequest({
    agentName: 'qa-object-creator',
    args: {
      label: `build-page-${index + 1}-${pageUnit.pageId}`,
      task: prompt,
      output_file: outputFile,
      output_format: 'json',
    },
    env: {
      QA_BROWSER_SCREENSHOT_DIR: screenshotRoute.writeDir,
      QA_BROWSER_USAGE_PATH: unitUsagePath(containerDir),
      QA_BROWSER_UNIT_ID: pageUnit.pageId,
      QA_BROWSER_PW_SESSION: deriveSessionName(runDir),
    },
    requires_env: BROWSER_UNIT_REQUIRED_ENV,
  }), generation }, { kind: 'object', unitId: pageUnit.pageId, generation, runDir })
}
