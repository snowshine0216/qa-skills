# AGENTS.md — AI Tool Instructions for qa-skills

This file configures AI coding assistants (Claude Code, Codex, etc.) working in this repository.

## Scope

These instructions apply to the entire repository. Subdirectory-specific overrides take precedence if present.

## Core Rules

1. **Follow CLAUDE.md** — functional programming, TDD, immutability, no shared mutable state
2. **TDD is mandatory** — write failing test before implementation
3. **Flat skills directory** — `skills/<name>/`, never nested subdirectories
4. **Never commit secrets** — `.env`, credentials, webhook URLs

## Skills Loading

Skills are discovered via `SKILL.md` files in `skills/*/SKILL.md`.

Required SKILL.md frontmatter:
```yaml
---
name: skill-name
description: One-line description of what this skill does
version: 0.1.0
command: scripts/run.sh
---
```

The `command:` field is executed by `bin/qa-skills run <name>`. It runs from the repo root (not the skill directory). Exit codes: 0=success, 1=usage error, 2=dependency missing, 3=execution failed.

## Notification Channel Selection

| Use case | Channel |
|----------|---------|
| RCA results | Teams (primary) |
| Cross-team QA alerts | Teams |
| Internal China team | Feishu |
| Daily summary | Both |

**Never pass webhook URL as CLI positional arg.** Always read from `TEAMS_WEBHOOK_URL` env var.

## Quality Gates

Before committing:
- [ ] `npm test` passes
- [ ] Bash scripts: `bash tests/<name>.sh` passes (if a corresponding test exists)
- [ ] No module > 200 lines
- [ ] No function > 50 lines
- [ ] Pure functions have no I/O side effects
- [ ] New skills have `SKILL.md` with valid frontmatter including `command:`

## Mandatory Libraries

- `lib/env.mjs` — config loading (all skills use this for credentials)
- `lib/output.mjs` — output directory resolution
- `lib/teams/client.mjs` — Teams notifications
- `lib/feishu/client.mjs` — Feishu notifications

Do not duplicate these — import from `lib/`.

## What NOT to Do

- Do not add GitHub Actions workflows (Jenkins is the cron scheduler)
- Do not use classes with mutable state
- Do not use axios — use native `fetch`
- Do not install Node via brew — use `nvm install 22` (minimum; prefer 25+)
- Do not use pip or poetry — use `uv`


<claude-mem-context>
# Memory Context

# [qa-skills/angry-hoover-e4f9d9] recent context, 2026-05-04 11:59am GMT+8

Legend: 🎯session 🔴bugfix 🟣feature 🔄refactor ✅change 🔵discovery ⚖️decision 🚨security_alert 🔐security_note
Format: ID TIME TYPE TITLE
Fetch details: get_observations([IDs]) | Search: mem-search skill

Stats: 50 obs (21,123t read) | 560,686t work | 96% savings

### Apr 19, 2026
S34 Commit and push QA browser test usage reporting fixes to main branch and close related GitHub issues (Apr 19 at 9:55 AM)
S36 Plan creation for fixing orchestrator loop multi-skill, jenkins skill, and ci-batch-report TODO items from qa-skills repository (Apr 19 at 9:56 AM)
S38 Design specification for QA skills orchestrator testing, Jenkins integration, and CI security fixes (Apr 19 at 10:04 AM)
S41 QA Dashboard and Advisory Gate Implementation Plan - Subagent-driven Development Using Worktree Setup (Apr 19 at 10:13 AM)
S43 Subagent-driven development execution of QA skills orchestrator Jenkins CI fixes design plan (Apr 19 at 10:23 AM)
384 10:28a 🔴 BATS Test Infrastructure NPM Integration Fixed
385 " 🟣 Dashboard Event Delegation Test Implementation Started
386 10:29a 🟣 Complete BATS Testing Infrastructure Implementation
388 10:31a 🟣 Unified Test Runner Script Created
387 " ✅ Git Status Shows Dashboard Test Implementation Progress
389 10:32a ✅ Dashboard Event Delegation Tests Task Completed with Subagent Success
397 10:46a ✅ QA Skills Testing Infrastructure Bootstrap Initiated
S100 Brainstorm and investigate 6 structural enhancements to qa-browser-test skill: screenshot organization, error tracking in objects_to_create.json, run.json/task.json sync, incremental findings finalization, per-unit events.jsonl tracking, and token usage visibility (Apr 19 at 10:46 AM)
399 10:47a ✅ BATS Testing Infrastructure Setup Complete
400 10:49a ✅ Comprehensive Test Suite Integration Complete
402 10:50a 🔵 Comprehensive BATS Testing Infrastructure Already Exists in Main Branch
403 10:52a 🔵 Worktree vs Main Branch Infrastructure Discrepancy Identified
405 " ✅ BATS Infrastructure Task Specification Compliance Validated
408 10:53a ✅ Code Quality Review Identifies Path Resolution Issues Requiring Fixes
422 11:11a 🔵 QA Skills Test Infrastructure Implementation Status
423 11:12a 🟣 Markdown Table Injection Security Module Complete
424 11:14a 🔴 Markdown Table Injection Vulnerability Fixed in CI Batch Reports
425 11:16a 🟣 QA Skills Sync Automation Script Created
442 11:51a 🔵 QA Orchestrator Jenkins CI Fixes Task Status Snapshot
443 11:53a 🔴 QA Skills Bash Test Cleanup and Duplicate File Removal
444 " 🔴 QA_SKILLS_ROOT Not Detected in Git Worktree Context
447 " 🔴 orchestrator-paths.bats Helper Import Fixed to Use test_helper
451 11:54a 🔴 Bats Test Helper Extended with setup_test_dir, cleanup_test_dir, assert_command_exists
452 " 🔵 orchestrator.sh Does Not Exist in qa-skills Repository
455 " 🔴 infrastructure.bats Test Updated to Check Correct orchestrate.sh Path
460 11:57a 🔴 All 26 Bats Tests Pass and Full Test Suite Green
461 " ✅ Tasks 6 and 7 Started: Jenkins Pipeline Integration Test and SPAWN_MANIFEST Detection Tests
463 12:02p 🟣 Jenkins Manifest Flow Integration Test Suite Created — 16 Tests All Pass
464 " 🔵 SPAWN_MANIFEST Handling Varies Across Orchestrate Scripts — No Single Pattern
468 12:03p 🟣 SPAWN_MANIFEST Detection Bats Test Suite Added — 32 New Tests
469 12:05p 🟣 Sliding Window Concurrency Semaphore Implemented for ci-batch-report
476 12:13p ✅ QA Orchestrator Jenkins CI Fixes Branch Pushed to Remote
487 12:34p 🔴 PR 120 Copilot Review Comments Addressed and Pushed
488 " 🔵 Full QA Skills Test Suite Passes at 58 Bats + 2412 Vitest
489 " 🔵 Bats assert_output_contains Gotcha: run Subshell Loses Parent $output
490 " ⚖️ PR 120 Code Review: Ship It With Two Documented Follow-Ups
### Apr 27, 2026
833 11:31a 🔵 QA Plan BCIN-7624: Browse Attributes/Elements inside User Hierarchy
834 " 🔵 BCIN-7624 QA Plan: Complete Checkpoint Structure — 117 Test Cases Across 22 Sections
### May 4, 2026
1006 9:48a ⚖️ qa-browser-test Skill Enhancement Brainstorm: 6 Structural Improvements Identified
1007 " 🔵 BCDA-8653 Output: 208 Screenshots Flat in Root, Inconsistent Naming Conventions
1008 " 🔵 run.json spawn_history Stuck at "pending" Despite Completed Stages
1009 " 🔵 qa-browser-test Skill Structure: 30 Lib Scripts, runStage.mjs is Core at 1532 Lines
1010 9:49a 🔵 run_usage.json All Zeros: Token Usage Never Aggregated Because Stage 8 Never Ran
1011 " 🔵 task.json vs run.json Responsibility Split Confirmed, Both Stale
1012 " 🔵 objects_to_create.json Has No Error Field: Partial Failures Are Silent
1013 " 🔵 events.jsonl: Only Stage-Level Events, No Per-Object Events; Last Event is object_creation Start
1014 " 🔵 findings.jsonl Has Only 2 Entries Despite 9 Objects Created; sync-findings Not Called Per Object
1015 " 🔵 Screenshots Dir Created by runStage.mjs but Subagents Save Flat — No Subfolder Enforcement
S102 Unified qa-browser-test per-unit durability rework — design phase: breaking change tolerance (Q2) and proposed data model schema (Q3) (May 4 at 9:51 AM)
1016 10:03a ⚖️ qa-browser-test Enhancement Strategy: Unified "Per-Unit Durability" Rework Chosen
1017 " 🔵 workflowState.mjs Is the Single I/O Layer for task.json and run.json
S104 User asked if superpowers writing-plans skill exists — confirmed and now actively using it to write an implementation plan (May 4 at 10:03 AM)
S101 Unified qa-browser-test enhancement design — investigating breaking change tolerance for schema rework across task.json, objects_to_create.json, events.jsonl, screenshots, and findings sync (May 4 at 10:03 AM)
1018 11:58a 🔵 superpowers:writing-plans Skill Content and Structure
S103 User asked whether the superpowers writing-plans skill exists — skill content was read and confirmed (May 4 at 11:58 AM)
**Investigated**: The full content of the superpowers:writing-plans SKILL.md file was read from the local plugin cache at /Users/xuyin/.codex/plugins/cache/openai-curated/superpowers/3c463363/skills/writing-plans/SKILL.md

**Learned**: The writing-plans skill exists and is fully defined. It produces TDD-based, zero-ambiguity implementation plans with exact file paths, complete code blocks, CLI commands with expected output, and a strict no-placeholder policy. Plans are saved to docs/superpowers/plans/YYYY-MM-DD-&lt;feature-name&gt;.md by default. After plan creation, execution can be handed off via subagent-driven development (recommended) or inline execution using executing-plans skill.

**Completed**: Confirmed the superpowers:writing-plans skill is installed and available. Full skill content was retrieved and reviewed.

**Next Steps**: Session appears to be in an informational/discovery phase — user was likely just checking skill availability. No active implementation work is underway. Next steps depend on whether the user wants to invoke the writing-plans skill for a specific feature or spec.


Access 561k tokens of past work via get_observations([IDs]) or mem-search skill.
</claude-mem-context>