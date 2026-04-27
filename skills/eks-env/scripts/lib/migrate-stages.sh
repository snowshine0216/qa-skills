#!/usr/bin/env bash
# migrate-stages.sh — stage record helpers shared by the migration script.
#
# Usage: source this file. Sets $STAGES_TSV and exposes:
#   stages_init <output_dir>
#       Truncate $STAGES_TSV and write header.
#   begin_stage <phase_id> <name>
#       Record stage start. Returns the start timestamp on stdout.
#   end_stage <phase_id> <name> <start_ts> <start_ms> <status> <summary>
#       Append a completed row. <status> in {pass, fail, skipped}.
#   skip_stage <phase_id> <name> <reason>
#       Append a skipped row in one shot.

STAGES_TSV=""

stages_init() {
  local out_dir="$1"
  STAGES_TSV="$out_dir/.stages.tsv"
  mkdir -p "$out_dir"
  printf "phase_id\tname\tstatus\tstarted_at\tfinished_at\tduration_ms\tsummary\n" > "$STAGES_TSV"
}

_iso_now()    { date -u +"%Y-%m-%dT%H:%M:%SZ"; }
_epoch_ms()   {
  local t
  t=$(date +%s%3N 2>/dev/null)
  # GNU date (Linux) produces all digits; BSD date (macOS) appends literal chars
  [[ "$t" =~ ^[0-9]+$ ]] && echo "$t" || echo $(( $(date +%s) * 1000 ))
}

begin_stage() {
  local phase_id="$1" name="$2"
  echo "$(_iso_now) $(_epoch_ms)"
}

end_stage() {
  local phase_id="$1" name="$2" start_iso="$3" start_ms="$4" status="$5" summary="$6"
  local end_iso end_ms duration
  end_iso=$(_iso_now)
  end_ms=$(_epoch_ms)
  # Guard against non-numeric epoch values (e.g. from a broken _epoch_ms) so the
  # row is still appended with duration=0 rather than aborting on printf %d failure.
  [[ "$start_ms" =~ ^[0-9]+$ ]] || start_ms=0
  [[ "$end_ms"   =~ ^[0-9]+$ ]] || end_ms=0
  duration=$((end_ms - start_ms))
  # Strip tabs/newlines from summary so the TSV stays one row per stage.
  summary=$(printf "%s" "$summary" | tr '\t\n' '  ')
  printf "%s\t%s\t%s\t%s\t%s\t%d\t%s\n" \
    "$phase_id" "$name" "$status" "$start_iso" "$end_iso" "$duration" "$summary" \
    >> "$STAGES_TSV"
}

skip_stage() {
  local phase_id="$1" name="$2" reason="$3"
  local now
  now=$(_iso_now)
  reason=$(printf "%s" "$reason" | tr '\t\n' '  ')
  printf "%s\t%s\t%s\t%s\t%s\t%d\t%s\n" \
    "$phase_id" "$name" "skipped" "$now" "$now" 0 "$reason" \
    >> "$STAGES_TSV"
}
