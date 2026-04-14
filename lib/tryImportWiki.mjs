// Utility: import a module with ERR_MODULE_NOT_FOUND discrimination.
// Rethrows syntax errors and reference errors — those are real bugs.
// Only catches ERR_MODULE_NOT_FOUND for graceful degradation.

/**
 * Import a module specifier, discriminating ERR_MODULE_NOT_FOUND from real errors.
 *
 * @param {string} specifier - The module specifier to import
 * @returns {Promise<{ mod: object|null, error: string|null }>}
 *   mod: the imported module (or null if not found)
 *   error: error message string (or null on success)
 */
export async function tryImportWiki(specifier) {
  try {
    const mod = await import(specifier)
    return { mod, error: null }
  } catch (err) {
    if (err.code === 'ERR_MODULE_NOT_FOUND') {
      return { mod: null, error: `Module not installed: ${specifier}` }
    }
    // Syntax errors, reference errors — real bugs, rethrow
    throw err
  }
}
