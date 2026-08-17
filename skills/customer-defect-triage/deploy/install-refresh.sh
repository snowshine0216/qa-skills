#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
LABEL="com.qa-skills.customer-defect-triage.refresh"
INSTALL_DIR="${HOME}/Library/Application Support/com.qa-skills.customer-defect-triage.refresh"
PLIST_DEST="${HOME}/Library/LaunchAgents/com.qa-skills.customer-defect-triage.refresh.plist"
DOMAIN="gui/$(id -u)"

mkdir -p "$INSTALL_DIR" "$(dirname "$PLIST_DEST")"
cp "${SCRIPT_DIR}/refresh-and-serve.sh" "${INSTALL_DIR}/refresh-and-serve.sh"
chmod +x "${INSTALL_DIR}/refresh-and-serve.sh"
cp "${SCRIPT_DIR}/${LABEL}.plist" "$PLIST_DEST"

launchctl bootout "${DOMAIN}/${LABEL}" 2>/dev/null || true
launchctl bootstrap "${DOMAIN}" "$PLIST_DEST"
