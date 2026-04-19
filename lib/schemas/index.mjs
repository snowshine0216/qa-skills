/**
 * Central exports for all schema definitions and validation utilities.
 * This module provides both runtime validation and TypeScript types for
 * artifacts shared between CI/QA skills.
 */

// Import validation functions
import {
  validateMetadata,
  validateFinalFailures,
  logValidationWarning
} from './schema-validator.mjs'

// Re-export validation functions
export {
  validateMetadata,
  validateFinalFailures,
  logValidationWarning
}

// TypeScript types are exported via the .d.ts file
// At runtime in Node.js, these won't exist but the types are available
// for JSDoc and TypeScript consumers

/**
 * Validate an artifact against its expected schema.
 * Dispatches to the appropriate validator based on the artifact type hint.
 *
 * @param {string} artifactType - Type hint: 'metadata' or 'final-failures'
 * @param {unknown} data - The data to validate
 * @returns {boolean} - True if valid, false if invalid (warnings logged)
 */
export function validateArtifact(artifactType, data) {
  switch (artifactType) {
    case 'metadata':
      return validateMetadata(data)
    case 'final-failures':
      return validateFinalFailures(data)
    default:
      console.warn(`[schema-validator] Unknown artifact type: ${artifactType}`)
      return false
  }
}

/**
 * Utility to validate artifacts with context from file paths.
 * Automatically determines the artifact type from the filename.
 *
 * @param {string} filePath - Path to the artifact file
 * @param {unknown} data - The data to validate
 * @returns {boolean} - True if valid, false if invalid
 */
export function validateArtifactFromPath(filePath, data) {
  if (filePath.endsWith('metadata.json')) {
    return validateMetadata(data)
  }
  if (filePath.endsWith('final-failures.json')) {
    return validateFinalFailures(data)
  }

  console.warn(`[schema-validator] Cannot determine artifact type from path: ${filePath}`)
  return false
}