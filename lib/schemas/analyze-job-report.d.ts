/**
 * TypeScript definitions for artifacts shared between ci-batch-report and analyze-job-report skills.
 * These types define the contract for metadata.json and final-failures.json files.
 */

/**
 * metadata.json - Contains job metadata written by analyze-job-report
 */
export interface JobMetadata {
  /** Full Jenkins job URL (e.g., "http://ci.example.com/job/MyJob/123/") */
  jobUrl: string

  /** Date in YYYY-MM-DD format (ISO date slice) (e.g., "2026-04-19") */
  date: string

  /** Base URL of the application under test, null if not available */
  baseUrl: string | null
}

/**
 * Verdict assigned to image comparison failures by orchestrator vision analysis
 */
export interface FailureVerdict {
  /** Classification of the failure */
  verdict: 'pending' | 'false_alarm' | 'real_failure' | 'update_baseline'

  /** Human-readable explanation of the verdict */
  reason: string
}

/**
 * Image artifacts fetched from Spectre for image comparison failures
 */
export interface FailureImages {
  /** Path to baseline (expected) image */
  baselineImg: string

  /** Path to actual (current) image */
  actualImg: string

  /** Path to diff image showing differences */
  diffImg: string

  /** Status of the Spectre image fetch operation */
  spectreStatus: string
}

/**
 * A single test failure - can be script error or image comparison
 */
export interface TestFailure {
  /** Test case identifier */
  tcId: string

  /** Spec file path/name where the failure occurred */
  specFile: string

  /** Error message from the test runner */
  errorMsg: string

  /** Spectre URL for image comparison failures (if applicable) */
  spectreUrl?: string

  /** Image artifacts for image comparison failures */
  images?: FailureImages

  /** Verdict from orchestrator analysis (primarily for image comparison) */
  verdict?: FailureVerdict
}

/**
 * final-failures.json - Array of failures with verdicts applied
 */
export type FinalFailures = TestFailure[]