/**
 * Runtime schema validation for artifacts shared between skills.
 * Logs warnings when schemas don't match but doesn't block operations.
 */

// Pure: log validation warning with consistent formatting
export function logValidationWarning(context, message) {
  console.warn(`[schema-validator] ${context}: ${message}`)
}

/**
 * Validate metadata.json structure
 * @param {unknown} metadata - The metadata object to validate
 * @returns {boolean} - True if valid, false if invalid
 */
export function validateMetadata(metadata) {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    logValidationWarning('metadata.json', 'input must be an object')
    return false
  }

  // Required fields
  if (!('jobUrl' in metadata)) {
    logValidationWarning('metadata.json', 'missing required field "jobUrl"')
    return false
  }

  if (!('date' in metadata)) {
    logValidationWarning('metadata.json', 'missing required field "date"')
    return false
  }

  if (!('baseUrl' in metadata)) {
    logValidationWarning('metadata.json', 'missing required field "baseUrl"')
    return false
  }

  // Type validation
  if (typeof metadata.jobUrl !== 'string') {
    logValidationWarning('metadata.json', 'field "jobUrl" must be a string')
    return false
  }

  if (typeof metadata.date !== 'string') {
    logValidationWarning('metadata.json', 'field "date" must be a string')
    return false
  }

  if (metadata.baseUrl !== null && typeof metadata.baseUrl !== 'string') {
    logValidationWarning('metadata.json', 'field "baseUrl" must be a string or null')
    return false
  }

  return true
}

/**
 * Validate final-failures.json structure
 * @param {unknown} failures - The failures array to validate
 * @returns {boolean} - True if valid, false if invalid
 */
export function validateFinalFailures(failures) {
  if (!Array.isArray(failures)) {
    logValidationWarning('final-failures.json', 'input must be an array')
    return false
  }

  for (let i = 0; i < failures.length; i++) {
    const failure = failures[i]
    const context = `final-failures.json[${i}]`

    if (!failure || typeof failure !== 'object' || Array.isArray(failure)) {
      logValidationWarning(context, 'failure must be an object')
      return false
    }

    // Required fields
    if (!('tcId' in failure)) {
      logValidationWarning(context, 'missing required field "tcId"')
      return false
    }

    if (!('specFile' in failure)) {
      logValidationWarning(context, 'missing required field "specFile"')
      return false
    }

    if (!('errorMsg' in failure)) {
      logValidationWarning(context, 'missing required field "errorMsg"')
      return false
    }

    // Type validation for required fields
    if (typeof failure.tcId !== 'string') {
      logValidationWarning(context, 'field "tcId" must be a string')
      return false
    }

    if (typeof failure.specFile !== 'string') {
      logValidationWarning(context, 'field "specFile" must be a string')
      return false
    }

    if (typeof failure.errorMsg !== 'string') {
      logValidationWarning(context, 'field "errorMsg" must be a string')
      return false
    }

    // Optional fields type validation
    if ('spectreUrl' in failure && typeof failure.spectreUrl !== 'string') {
      logValidationWarning(context, 'field "spectreUrl" must be a string')
      return false
    }

    // Validate verdict object
    if ('verdict' in failure) {
      if (!failure.verdict || typeof failure.verdict !== 'object' || Array.isArray(failure.verdict)) {
        logValidationWarning(context, 'verdict must be an object')
        return false
      }

      if (!('verdict' in failure.verdict)) {
        logValidationWarning(context, 'verdict.verdict is required')
        return false
      }

      if (!('reason' in failure.verdict)) {
        logValidationWarning(context, 'verdict.reason is required')
        return false
      }

      const validVerdicts = ['pending', 'false_alarm', 'real_failure', 'update_baseline']
      if (!validVerdicts.includes(failure.verdict.verdict)) {
        logValidationWarning(context, 'verdict.verdict must be one of: pending, false_alarm, real_failure, update_baseline')
        return false
      }

      if (typeof failure.verdict.reason !== 'string') {
        logValidationWarning(context, 'verdict.reason must be a string')
        return false
      }
    }

    // Validate images object
    if ('images' in failure) {
      if (!failure.images || typeof failure.images !== 'object' || Array.isArray(failure.images)) {
        logValidationWarning(context, 'images must be an object')
        return false
      }

      // All image fields are required when images object exists
      const requiredImageFields = ['baselineImg', 'actualImg', 'diffImg', 'spectreStatus']
      for (const field of requiredImageFields) {
        if (!(field in failure.images)) {
          logValidationWarning(context, `images.${field} is required`)
          return false
        }

        if (typeof failure.images[field] !== 'string') {
          logValidationWarning(context, `images.${field} must be a string`)
          return false
        }
      }
    }
  }

  return true
}