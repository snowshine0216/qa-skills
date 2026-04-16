// Pure: dependency classification for qa-browser-test pipeline.
//
// Classifies test dependencies into 4 types: none, files_only, objects_only, files_and_objects.
// Detects platform object references via phrase-based regex patterns.
// Builds user prompts when platform config is missing.

// Phrase-based patterns to avoid false positives on bare English words.
// Each pattern matches contextual phrases that indicate a platform object is needed.
const PLATFORM_PATTERNS = [
  { re: /\b(?:prompted?\s+dossier|open\s+(?:a\s+)?dossier|create\s+(?:a\s+)?dossier|dossier\s+with)\b/i, type: 'dashboard' },
  { re: /\b(?:prompted?\s+dashboard|open\s+(?:a\s+)?dashboard|create\s+(?:a\s+)?dashboard|dashboard\s+with)\b/i, type: 'dashboard' },
  { re: /\b(?:prompted?\s+report|create\s+(?:a\s+)?report|run\s+(?:the\s+)?(?:prompted?\s+)?report)\b/i, type: 'report' },
  { re: /\b(?:create\s+(?:a\s+)?document|prompted?\s+document|open\s+(?:a\s+)?document\s+with)\b/i, type: 'document' },
  { re: /\b(?:attribute\s+qualification\s+prompt|hierarchy\s+qualification\s+prompt|import[- ]enabled\s+prompt)\b/i, type: 'prompt' },
]

// Pure: classify dependency type from prerequisites inventory.
// Returns 'none' | 'files_only' | 'objects_only' | 'files_and_objects'.
export function classifyDependencyType(inventory) {
  const standaloneList = inventory?.standalone
  const platformList = inventory?.platform
  const hasFiles = Array.isArray(standaloneList) && standaloneList.length > 0
  const hasObjects = Array.isArray(platformList) && platformList.length > 0

  if (!hasFiles && !hasObjects) return 'none'
  if (hasFiles && !hasObjects) return 'files_only'
  if (!hasFiles && hasObjects) return 'objects_only'
  return 'files_and_objects'
}

// Pure: scan parsed plan scenarios for platform object references.
// Returns deduplicated array of { object_type, description, needed_by }.
export function detectPlatformObjectReferences(parsedPlan) {
  if (!parsedPlan?.scenarios) return []

  const seen = new Map() // description → { object_type, description, needed_by[] }

  for (const scenario of parsedPlan.scenarios) {
    const steps = scenario.steps || []
    for (const step of steps) {
      if (!step.action) continue
      for (const { re, type } of PLATFORM_PATTERNS) {
        if (!re.test(step.action)) continue
        const key = `${type}::${step.action}`
        if (seen.has(key)) {
          const entry = seen.get(key)
          if (!entry.needed_by.includes(scenario.id)) {
            entry.needed_by.push(scenario.id)
          }
        } else {
          seen.set(key, {
            object_type: type,
            description: step.action,
            needed_by: [scenario.id],
          })
        }
        break // one match per step is enough
      }
    }
  }

  return [...seen.values()]
}

// Pure: build user prompt context when platform objects are detected but no config supplied.
export function buildPlatformConfigPrompt(detectedObjects, envInfo) {
  if (detectedObjects.length === 0) {
    return 'No platform objects detected.'
  }

  const objectList = detectedObjects
    .map((obj, i) => `  ${i + 1}. **${obj.object_type}**: "${obj.description}" (needed by: ${obj.needed_by.join(', ')})`)
    .join('\n')

  return `## Platform Objects Detected — Configuration Required

The QA plan references platform objects that need to be created or configured.

### Environment
- URL: ${envInfo.url || 'unknown'}
- User: ${envInfo.user || 'unknown'}
- Project: ${envInfo.project || 'unknown'}

### Detected Objects
${objectList}

### Required Information
For each object, provide a \`--platform-config\` JSON file with:
- \`object_type\`: Type of object (dashboard, report, document, prompt)
- \`object_name\`: Concrete name (e.g., QA-AttrQual-Category-Import-Dashboard)
- \`prereq_kind\`: "platform"
- \`creation_steps\`: How to create the object
- \`save_location\`: Where to save in the platform (e.g., Shared Reports/BCED-4945)
- \`platform_info\`: { env_url, account, path }
`
}

// Pure: build human-readable dependency summary.
export function buildDependencySummary(inventory, dependencyType) {
  const fileCount = inventory?.standalone?.length ?? 0
  const objectCount = inventory?.platform?.length ?? 0

  switch (dependencyType) {
    case 'none':
      return 'Dependency classification: no dependencies detected. Test plan can execute directly.'
    case 'files_only':
      return `Dependency classification: ${fileCount} test data file(s) required. Files will be auto-generated.`
    case 'objects_only':
      return `Dependency classification: ${objectCount} platform object(s) required. Object creation stage will run.`
    case 'files_and_objects':
      return `Dependency classification: ${fileCount} file(s) + ${objectCount} platform object(s) required. Files auto-generated, object creation stage will run.`
    default:
      return `Dependency classification: unknown type "${dependencyType}".`
  }
}
