#!/usr/bin/env node
/**
 * Phase 1: Build spawn manifest for feature context collection subagent.
 *
 * The subagent fetches:
 *  1. SE design Confluence page → context/feature_design.json
 *  2. Sub-task remote links / comments → context/feature_prs.json
 */

import { writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainModule } from '../../../../../lib/isMainModule.mjs';
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs';

const SKILL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

// Where the planner's cached Confluence design copy lives. Planner runs are
// run-scoped since S0 (<feature>/runs/<run-id>/), so the old
// `${runDir}/../../../output/qa-plan-orchestrator/${featureKey}/context/...`
// climb now points at a directory that holds runs/, not artifacts. Resolved by
// the caller (it reads the `latest` pointer) and passed in, so this builder
// stays pure.
function cachedDesignInstruction(featureKey, plannerCachedDesignPath) {
  if (plannerCachedDesignPath) {
    return `Check \`${plannerCachedDesignPath}\` if it exists (re-use cached copy).`;
  }
  const layout = `output/qa-plan-orchestrator/${featureKey}/runs/<run-id>/context/confluence_design_${featureKey}.md`;
  return `Check the planner's latest run for this feature — \`${layout}\`, where <run-id> is named by the sibling \`latest\` pointer file — and re-use it if present.`;
}

export function buildFeatureContextPrompt({
  featureKey,
  runDir,
  subTaskKeys,
  seDesignUrl,
  featureContextRef,
  plannerCachedDesignPath = '',
}) {
  const subTaskList =
    subTaskKeys.length > 0
      ? subTaskKeys.map((k) => `  - ${k}`).join('\n')
      : '  (none found — still check parent remote links and comments)';

  const seDesignBlock = seDesignUrl
    ? `SE_DESIGN_URL override: ${seDesignUrl}`
    : 'No SE_DESIGN_URL override — resolve from Jira custom field or description links.';

  return `# Feature Context Collection Task

## Role
You are a QA context collector. Your task is to fetch the SE design documentation and
feature implementation PRs for ${featureKey} and write two structured JSON artifacts.

## Reference
Read the schema and collection rules at: \`${featureContextRef}\`

## Part 1 — Feature Design Collection

Fetch the SE design Confluence page for ${featureKey}.

${seDesignBlock}

Resolution order:
1. Use SE_DESIGN_URL override if provided above.
2. Read the \`SE Design\` custom field from \`jira issue view ${featureKey} --raw\`.
3. Scan the Jira description/ADF body for Confluence page URLs.
4. ${cachedDesignInstruction(featureKey, plannerCachedDesignPath)}

If a page is found, extract:
- backgroundText: the Background or Introduction section
- problemText: the Problem or Motivation section
- solutionText: the Solution or Design section
- outOfScopeText: Out of Scope or Exclusions section

Write to: \`${runDir}/context/feature_design.json\`

Schema:
\`\`\`json
{
  "pageId": "<string or null>",
  "pageUrl": "<string or null>",
  "title": "<string or null>",
  "backgroundText": "<string>",
  "problemText": "<string>",
  "solutionText": "<string>",
  "outOfScopeText": "<string>",
  "excerpt": "<first 200 chars of body or null>",
  "source": "confluence | jira_description | planner_design | fallback"
}
\`\`\`

If no design page is reachable, write the file with empty strings and \`"source": "fallback"\`.
Do NOT block or error — always write the file.

## Part 2 — Feature PR Collection

Collect all GitHub PR URLs linked to ${featureKey} and its sub-tasks.

Sub-tasks of ${featureKey}:
${subTaskList}

Collection steps (cap at 50 sub-tasks):
1. For every child key, inspect Jira comments and remote links first: call
   \`jira issue view <CHILD> --raw\`, then extract GitHub PR URLs from its comment bodies
   and remote links (\`/rest/api/3/issue/<CHILD>/remotelink\`).
2. For every child key, then run \`gh search prs "<ISSUE-KEY>"\`. Keep only canonical PRs
   whose titles start with \`^ISSUE-KEY[;:]\`; do not accept a body-only, number-only, or
   non-prefix match.
3. Re-check the parent ${featureKey} comments and remote links with
   \`jira issue view ${featureKey} --raw\` and \`/rest/api/3/issue/${featureKey}/remotelink\`.
4. Resolve every candidate URL's state before writing the artifact, regardless of whether it came from Jira comments, Jira remote links, or \`gh search prs\`.
   Exclude every candidate whose resolved state is \`CLOSED\`. Retain only \`OPEN\` and \`MERGED\` candidates. Use state only for filtering; do not write it to \`feature_prs.json\`.
5. Deduplicate canonical PRs by \`owner/repository#number\` before writing the artifact.

Write to: \`${runDir}/context/feature_prs.json\`

Schema — array of objects:
\`\`\`json
[
  {
    "url": "<GitHub PR URL>",
    "repository": "<owner/repo>",
    "number": <integer>,
    "linkedIssueKey": "<sub-task or parent key>",
    "sourceKind": "feature_change",
    "extractionSource": "subtask_remotelinks | subtask_comments | subtask_github_search | parent_remotelinks | parent_comments",
    "notes": "<optional string>"
  }
]
\`\`\`

If no PRs are found, write an empty array \`[]\`. Do NOT block or error — always write the file.

## Completion

After writing both files, output exactly:
\`FEATURE_CONTEXT_DONE\`
`;
}

export function buildFeatureContextManifest(prompt) {
  return {
    version: 1,
    source_kind: 'qa-summary-feature-context',
    count: 1,
    requests: [
      buildDispatchRequest({
        args: {
          task: prompt,
          mode: 'run',
          runtime: 'subagent',
        },
      }),
    ],
  };
}

async function main() {
  const [featureKey, runDir, subTaskKeysJson, seDesignUrl] = process.argv.slice(2);
  if (!featureKey || !runDir) {
    process.stderr.write(
      'Usage: build_feature_context_spawn_manifest.mjs <feature-key> <run-dir> [sub-task-keys-json] [se-design-url]\n'
    );
    process.exit(1);
  }

  const subTaskKeys = subTaskKeysJson ? JSON.parse(subTaskKeysJson) : [];
  const featureContextRef = join(SKILL_ROOT, 'references', 'feature-context.md');

  const prompt = buildFeatureContextPrompt({
    featureKey,
    runDir,
    subTaskKeys,
    seDesignUrl: seDesignUrl || null,
    featureContextRef,
  });
  const manifest = buildFeatureContextManifest(prompt);

  const manifestPath = join(runDir, 'phase1_feature_context_manifest.json');
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  process.stdout.write(`SPAWN_MANIFEST: ${manifestPath}\n`);
}

if (isMainModule(import.meta.url)) {
  main().catch((err) => {
    process.stderr.write(`${err.message}\n`);
    process.exit(1);
  });
}
