/**
 * Pure functions for Tavily search operations.
 * Separates business logic from I/O and CLI parsing.
 */

/**
 * Build the request body for Tavily API.
 * Pure function: no side effects, no external dependencies.
 *
 * @param {Object} opts - Options object
 * @param {string} opts.query - Search query
 * @param {number} opts.n - Number of results (will be clamped to 1-20)
 * @param {string} opts.searchDepth - 'basic' or 'advanced'
 * @param {string} opts.topic - 'general' or 'news'
 * @param {number} [opts.days] - Days to search back (news topic only)
 * @returns {Object} Request body for Tavily API
 */
export const buildSearchBody = ({ query, n, searchDepth, topic, days }) => {
  const body = {
    query,
    search_depth: searchDepth,
    topic,
    max_results: Math.max(1, Math.min(n, 20)),
    include_answer: true,
    include_raw_content: false,
  }

  // Only include days for news topic
  if (topic === 'news' && days !== undefined && days !== null) {
    body.days = days
  }

  return body
}

/**
 * Format Tavily search results as markdown.
 * Pure function: transforms data without side effects.
 *
 * @param {Object} data - Response from Tavily API
 * @param {Array} data.results - Array of result objects
 * @param {string} [data.answer] - AI-generated answer (optional)
 * @param {number} n - Max results to include
 * @returns {string} Formatted markdown output
 */
export const formatResults = (data, n) => {
  const results = (data.results ?? []).slice(0, n)

  if (results.length === 0) {
    return ''
  }

  const lines = []

  for (const r of results) {
    const title = String(r?.title ?? '').trim()
    const url = String(r?.url ?? '').trim()
    const content = String(r?.content ?? '').trim()
    const score = r?.score ? ` (relevance: ${(r.score * 100).toFixed(0)}%)` : ''

    // Skip results without title or URL
    if (!title || !url) {
      continue
    }

    lines.push(`- **${title}**${score}`)
    lines.push(`  ${url}`)

    if (content) {
      const truncated = content.length > 300 ? content.slice(0, 300) + '...' : content
      lines.push(`  ${truncated}`)
    }

    lines.push('')
  }

  return lines.join('\n')
}

/**
 * CLI entry point: parse args, fetch from Tavily, format output.
 * Guarded by import.meta.url check to isolate side effects.
 */
if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const args = process.argv.slice(2)

  if (args.length === 0 || args[0] === '-h' || args[0] === '--help') {
    console.error(`Usage: search.mjs "query" [-n 5] [--deep] [--topic general|news] [--days 7]`)
    process.exit(2)
  }

  // Parse arguments
  const query = args[0]
  let n = 5
  let searchDepth = 'basic'
  let topic = 'general'
  let days = null

  for (let i = 1; i < args.length; i++) {
    const a = args[i]
    if (a === '-n') {
      n = Number.parseInt(args[i + 1] ?? '5', 10)
      i++
      continue
    }
    if (a === '--deep') {
      searchDepth = 'advanced'
      continue
    }
    if (a === '--topic') {
      topic = args[i + 1] ?? 'general'
      i++
      continue
    }
    if (a === '--days') {
      days = Number.parseInt(args[i + 1] ?? '7', 10)
      i++
      continue
    }
    console.error(`Unknown arg: ${a}`)
    process.exit(2)
  }

  // Get API key from environment (fail-fast if absent)
  const apiKey = process.env.TAVILY_API_KEY?.trim()
  if (!apiKey) {
    console.error('Missing TAVILY_API_KEY environment variable')
    process.exit(1)
  }

  // Build request body (pure function)
  const body = buildSearchBody({ query, n, searchDepth, topic, days })
  body.api_key = apiKey

  // Fetch and output
  try {
    const resp = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    })

    if (!resp.ok) {
      const text = await resp.text().catch(() => '')
      throw new Error(`Tavily Search failed (${resp.status}): ${text}`)
    }

    const data = await resp.json()

    // Print AI-generated answer if available
    if (data.answer) {
      console.log('## Answer\n')
      console.log(data.answer)
      console.log('\n---\n')
    }

    // Print results
    console.log('## Sources\n')
    const formatted = formatResults(data, n)
    if (formatted) {
      console.log(formatted)
    }
  } catch (err) {
    console.error(err.message)
    process.exit(1)
  }
}
