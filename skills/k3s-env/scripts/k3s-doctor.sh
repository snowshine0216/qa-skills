#!/usr/bin/env bash
set -u -o pipefail

MODE="${1:-}"
TARGET_HOST="${2:-}"
ROTATION_GUIDE="skills/k3s-env/references/certificate-rotation.md"
SCRIPT_DIR="${BASH_SOURCE[0]%/*}"

validate_input() {
  case "$MODE" in
    doctor|cert-status) ;;
    *) printf 'Unsupported probe mode: %s\n' "$MODE" >&2; return 1 ;;
  esac

  if [[ ! "$TARGET_HOST" =~ ^[A-Za-z0-9._-]+$ ]]; then
    printf 'Invalid host: %s\n' "$TARGET_HOST" >&2
    return 1
  fi
}

require_dependencies() {
  if ! command -v ssh >/dev/null 2>&1; then
    printf 'Missing dependency: ssh\n' >&2
    return 2
  fi
}

run_remote_probe() {
  ssh -o BatchMode=yes -o ConnectTimeout=10 -o ServerAliveInterval=10 \
    -o ServerAliveCountMax=1 -- "$TARGET_HOST" \
    /usr/bin/timeout --kill-after=5s 30s /usr/bin/bash -s \
    < "$SCRIPT_DIR/k3s-remote-probe.sh"
}

classify_probe() {
  local probe_output="$1"
  local unhealthy=0
  local rotation_required=0
  local rotation_soon=0
  local ca_attention=0
  local scan_error=0
  local probe_error=0
  local leaf_count=0
  local seen_k3s=0
  local seen_service=0
  local seen_readyz=0
  local seen_kubeconfig=0
  local tls_scan_count=0
  local tls_scan_ok_count=0
  local record field1 field2 field3 _field4

  while IFS='|' read -r record field1 field2 field3 _field4; do
    case "$record" in
      K3S)
        seen_k3s=1
        if [ "$field1" != present ]; then
          unhealthy=1
          [ "$field1" = version-error ] && probe_error=1
        fi
        ;;
      SERVICE)
        seen_service=1
        [ "$field1" = active ] || unhealthy=1
        ;;
      READYZ)
        seen_readyz=1
        [ "$field1" = ok ] || unhealthy=1
        ;;
      PRIVILEGE) unhealthy=1 ;;
      KUBECONFIG_MATCH)
        seen_kubeconfig=1
        case "$field1" in
          yes) ;;
          missing|no) unhealthy=1 ;;
          *) probe_error=1 ;;
        esac
        ;;
      TLS_SCAN)
        tls_scan_count=$((tls_scan_count + 1))
        if [ "$field1" = ok ]; then
          tls_scan_ok_count=$((tls_scan_ok_count + 1))
        else
          scan_error=1
        fi
        ;;
      CERT)
        case "$field3" in
          SCAN_ERROR) scan_error=1 ;;
          OK|EXPIRED|ROTATE_SOON)
            if [ "$field2" = ca ]; then
              [ "$field3" = OK ] || ca_attention=1
            else
              leaf_count=$((leaf_count + 1))
              [ "$field3" = EXPIRED ] && rotation_required=1
              [ "$field3" = ROTATE_SOON ] && rotation_soon=1
            fi
            ;;
          *) scan_error=1 ;;
        esac
        ;;
    esac
  done <<< "$probe_output"

  [ "$leaf_count" -gt 0 ] || unhealthy=1
  [ "$seen_k3s" -eq 1 ] || unhealthy=1
  [ "$seen_service" -eq 1 ] || unhealthy=1
  [ "$seen_readyz" -eq 1 ] || unhealthy=1
  [ "$seen_kubeconfig" -eq 1 ] || unhealthy=1
  if [ "$tls_scan_count" -ne 1 ] || [ "$tls_scan_ok_count" -ne 1 ]; then
    scan_error=1
  fi

  if [ "$probe_error" -eq 1 ]; then
    printf '%s\n' 'VERDICT|PROBE_ERROR'
    return 3
  fi
  if [ "$scan_error" -eq 1 ]; then
    printf '%s\n' 'VERDICT|CERT_SCAN_ERROR'
    return 3
  fi
  if [ "$ca_attention" -eq 1 ]; then
    printf 'VERDICT|CA_ATTENTION|%s\n' "$ROTATION_GUIDE"
    return 3
  fi
  if [ "$rotation_required" -eq 1 ]; then
    printf 'VERDICT|ROTATION_REQUIRED|%s\n' "$ROTATION_GUIDE"
    return 3
  fi
  if [ "$unhealthy" -eq 1 ]; then
    printf '%s\n' 'VERDICT|UNHEALTHY'
    return 3
  fi
  if [ "$rotation_soon" -eq 1 ]; then
    printf 'VERDICT|ROTATION_SOON|%s\n' "$ROTATION_GUIDE"
    return 3
  fi

  printf '%s\n' 'VERDICT|HEALTHY'
}

main() {
  local probe_output

  validate_input || return $?
  require_dependencies || return $?
  if ! probe_output="$(run_remote_probe)"; then
    printf 'Probe failed for %s\n' "$TARGET_HOST" >&2
    return 3
  fi

  if [ "$MODE" = cert-status ]; then
    printf '%s\n' "$probe_output" \
      | grep -E '^(K3S|SERVICE|READYZ|PRIVILEGE|KUBECONFIG_MATCH|TLS_SCAN|CERT)\|'
  else
    printf '%s\n' "$probe_output"
  fi
  classify_probe "$probe_output"
}

main "$@"
