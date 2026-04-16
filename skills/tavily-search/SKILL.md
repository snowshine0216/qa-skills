---
name: tavily-search
description: AI-optimized web search via Tavily API with automatic summarization.
version: 1.0.0
command: node skills/tavily-search/scripts/search.mjs
---

## Preamble (run first)

```bash
# <!-- qa-skills-telemetry -->
python3 -c 'import time;print(int(time.time()*1000))' > "/tmp/.qa-skills-tel-tavily-search" 2>/dev/null || echo "$(date +%s)000" > "/tmp/.qa-skills-tel-tavily-search" 2>/dev/null || true
_QS_HOME="${QA_SKILLS_HOME:-$HOME/.qa-skills}"
_UPD=$("$_QS_HOME/bin/qa-skills-update-check" 2>/dev/null || true)
[ -n "$_UPD" ] && echo "$_UPD" || true
```

**BLOCKING REQUIREMENT**: If output contains `UPGRADE_AVAILABLE`, you MUST stop and read `${QA_SKILLS_HOME:-$HOME/.qa-skills}/skills/qa-skills-upgrade/SKILL.md` and follow the inline upgrade flow BEFORE doing anything else. Do NOT skip or defer.

# Tavily Search Skill

Performs AI-optimized web searches using the Tavily API. Returns both an AI-generated answer (if available) and ranked sources with relevance scores.

## Usage

```bash
node skills/tavily-search/scripts/search.mjs "query" [-n 5] [--deep] [--topic general|news] [--days 7]
```

### Options

- `query` (required): Search query string
- `-n N`: Number of results to return (1-20, default: 5)
- `--deep`: Use advanced search depth (default: basic)
- `--topic`: Search topic: `general` or `news` (default: general)
- `--days`: For news topic, search results from last N days (default: 7, only used with `--topic news`)

### Examples

```bash
# Basic search
node skills/tavily-search/scripts/search.mjs "latest AI breakthroughs"

# News search with specific timeframe
node skills/tavily-search/scripts/search.mjs "cloud security" --topic news --days 30 -n 10

# Deep search with many results
node skills/tavily-search/scripts/search.mjs "renewable energy adoption" --deep -n 20
```

## Environment Variables

- **`TAVILY_API_KEY`** (required): Tavily API key for authentication. No default value, no fallback.
  - Obtain from https://tavily.com
  - Must be set before running: `export TAVILY_API_KEY=your-key-here`

## Output

Returns markdown formatted output with:

1. **Answer section**: AI-generated summary of search results (if available)
2. **Sources section**: Ranked list of search results with:
   - Title (bold)
   - Relevance score (percentage)
   - URL
   - Content excerpt (first 300 characters)

## Implementation Notes

- Uses ESM (ES Modules)
- Pure functions separated from I/O boundaries
- No API key stored in code; requires environment variable
- Supports both general web search and news search with temporal filtering
- Results are clamped to 1-20 to respect API limits

## Telemetry (run last)

After completing this skill's workflow, run this to record usage:

```bash
"${QA_SKILLS_HOME:-$HOME/.qa-skills}/bin/qa-skills-telemetry" "tavily-search" "success" 2>/dev/null || true
```

If the skill errored, replace "success" with "error". If unsure, use "unknown".
This is fire-and-forget, opt-in, and never blocks your workflow.
