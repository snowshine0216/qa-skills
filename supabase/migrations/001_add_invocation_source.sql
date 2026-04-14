-- 001_add_invocation_source.sql
-- Add invocation_source column to telemetry table.
-- Tracks how the skill was invoked: "skill-tool" (Claude Code), "cli", "copilot", etc.
-- This is a REFERENCE file. Apply via Supabase dashboard SQL editor:
--   Project: yhbzezkmjiwosdaysgeh
--   SQL Editor → New Query → paste and run

ALTER TABLE telemetry ADD COLUMN IF NOT EXISTS invocation_source TEXT;
