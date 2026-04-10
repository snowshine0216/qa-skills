#!/usr/bin/env bash
# Copy user-provided materials folder into the run's context directory.
# Generates a text index; binary files are listed by name only.
# Output: $RUN_DIR/context/user_materials/ + $RUN_DIR/context/user_materials_index.txt
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./common.sh
source "${SCRIPT_DIR}/common.sh"

RUN_DATE="$1"
MATERIALS_PATH="$2"
RUN_DIR="$(run_dir "${RUN_DATE}")"
DEST="${RUN_DIR}/context/user_materials"
INDEX="${RUN_DIR}/context/user_materials_index.txt"

if [[ ! -d "${MATERIALS_PATH}" && ! -f "${MATERIALS_PATH}" ]]; then
  log_warn "Materials path not found: ${MATERIALS_PATH}"
  exit 0
fi

log_info "Materials: copying from ${MATERIALS_PATH}"

if [[ -d "${MATERIALS_PATH}" ]]; then
  # -P: never follow symlinks (prevents path traversal into sensitive files)
  cp -RP "${MATERIALS_PATH}/." "${DEST}/"
else
  cp -P "${MATERIALS_PATH}" "${DEST}/"
fi

# Build index listing all files with sizes
{
  find "${DEST}" -type f | sort | while read -r f; do
    size=$(wc -c < "${f}" | tr -d ' ')
    printf '- %s (%s bytes)\n' "$(basename "${f}")" "${size}"
  done
} > "${INDEX}"

count=$(grep -c '^-' "${INDEX}" 2>/dev/null || echo 0)
log_info "Materials: indexed ${count} file(s) to ${INDEX}"
