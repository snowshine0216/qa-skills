/**
 * Markdown table sanitization utilities to prevent injection attacks
 *
 * This module provides functions to sanitize values that will be interpolated
 * into markdown tables, preventing table structure injection via pipe characters
 * and content injection via newlines.
 */

/**
 * Sanitizes a single value for safe inclusion in markdown tables.
 *
 * Strips dangerous characters that could break table structure:
 * - Pipe characters (|) that would break table column alignment
 * - Newline characters (\n, \r\n, \r) that would break table row structure
 *
 * @param {any} value - The value to sanitize (will be converted to string)
 * @returns {string} The sanitized value safe for markdown table inclusion
 */
export function sanitizeTableValue(value) {
  // Convert to string and handle null/undefined
  const stringValue = String(value ?? '')

  // Remove all pipe characters and newline variations
  return stringValue
    .replace(/\|/g, '')           // Remove pipe characters
    .replace(/\r?\n/g, '')        // Remove newlines (\n and \r\n)
    .replace(/\r/g, '')           // Remove standalone carriage returns
}

/**
 * Sanitizes multiple values for safe inclusion in markdown tables.
 *
 * @param {...any} values - Variable number of values to sanitize
 * @returns {string[]} Array of sanitized values
 */
export function sanitizeMultipleValues(...values) {
  return values.map(sanitizeTableValue)
}

/**
 * Convenience function alias for sanitizeMultipleValues.
 * Provides a clear semantic name for table interpolation contexts.
 *
 * @param {...any} values - Variable number of values to sanitize
 * @returns {string[]} Array of sanitized values safe for markdown table inclusion
 */
export function sanitizeForMarkdownTable(...values) {
  return sanitizeMultipleValues(...values)
}