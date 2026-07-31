#!/usr/bin/env bats

load 'helpers/test_helper'

ENTRY="$QA_SKILLS_ROOT/skills/k3s-env/scripts/run.sh"
REMOTE_PROBE="$QA_SKILLS_ROOT/skills/k3s-env/scripts/k3s-remote-probe.sh"

write_ssh_stub() {
  local stub_dir="$1"
  local certificate_state="$2"
  local ca_state="${3:-OK}"
  local readyz_state="${4:-ok}"
  local kubeconfig_state="${5:-yes}"

  cat > "$stub_dir/ssh" <<EOF
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "\$*" > "\$SSH_LOG"
cat > "\$SSH_STDIN_LOG"
printf '%s\n' \
  'K3S|present|v1.32.6+k3s1' \
  'SERVICE|active' \
  'READYZ|$readyz_state' \
  'KUBECONFIG_MATCH|$kubeconfig_state' \
  'TLS_SCAN|ok' \
  'CERT|client-admin.crt|leaf|$certificate_state|Jul 30 14:00:00 2027 GMT' \
  'CERT|server-ca.crt|ca|$ca_state|Jul 24 14:00:00 2035 GMT'
EOF
  chmod +x "$stub_dir/ssh"
}

write_empty_tls_ssh_stub() {
  local stub_dir="$1"

  cat > "$stub_dir/ssh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
cat > "$SSH_STDIN_LOG"
  printf '%s\n' \
  'K3S|present|v1.32.6+k3s1' \
  'SERVICE|active' \
  'READYZ|ok' \
  'KUBECONFIG_MATCH|yes' \
  'TLS_SCAN|none'
EOF
  chmod +x "$stub_dir/ssh"
}

@test "help describes the read-only command surface" {
  run bash "$ENTRY" help

  assert_success
  [[ "$output" == *"doctor <host>"* ]]
  [[ "$output" == *"cert-status <host>"* ]]
}

@test "unknown verbs are usage errors" {
  run bash "$ENTRY" rotate-now tec-l-1235033

  [ "$status" -eq 1 ]
  [[ "$output" == *"Unknown command"* ]]
}

@test "doctor rejects unsafe host values before invoking ssh" {
  local stub_dir="$TEST_TEMP_DIR/bin"
  local ssh_log="$TEST_TEMP_DIR/ssh.log"
  mkdir -p "$stub_dir"
  write_ssh_stub "$stub_dir" OK

  run env PATH="$stub_dir:$PATH" SSH_LOG="$ssh_log" SSH_STDIN_LOG="$TEST_TEMP_DIR/stdin" \
    bash "$ENTRY" doctor 'tec-l-1235033;reboot'

  [ "$status" -eq 1 ]
  [ ! -e "$ssh_log" ]
}

@test "doctor reports a healthy k3s control plane" {
  local stub_dir="$TEST_TEMP_DIR/bin"
  local ssh_log="$TEST_TEMP_DIR/ssh.log"
  local stdin_log="$TEST_TEMP_DIR/stdin"
  mkdir -p "$stub_dir"
  write_ssh_stub "$stub_dir" OK

  run env PATH="$stub_dir:$PATH" SSH_LOG="$ssh_log" SSH_STDIN_LOG="$stdin_log" \
    bash "$ENTRY" doctor tec-l-1235033

  assert_success
  [[ "$output" == *"VERDICT|HEALTHY"* ]]
  [ "$(cat "$ssh_log")" = "-o BatchMode=yes -o ConnectTimeout=10 -o ServerAliveInterval=10 -o ServerAliveCountMax=1 -- tec-l-1235033 /usr/bin/timeout --kill-after=5s 30s /usr/bin/bash -s" ]
  grep -q 'x509 -checkend 10368000' "$stdin_log"
  grep -q -- '--request-timeout=10s' "$stdin_log"
  grep -q 'client-certificate-data' "$stdin_log"
  ! grep -q '/usr/bin/cmp' "$stdin_log"
}

@test "doctor turns expired leaves into a rotation-required failure" {
  local stub_dir="$TEST_TEMP_DIR/bin"
  mkdir -p "$stub_dir"
  write_ssh_stub "$stub_dir" EXPIRED

  run env PATH="$stub_dir:$PATH" SSH_LOG="$TEST_TEMP_DIR/ssh.log" \
    SSH_STDIN_LOG="$TEST_TEMP_DIR/stdin" bash "$ENTRY" doctor tec-l-1235033

  [ "$status" -eq 3 ]
  [[ "$output" == *"VERDICT|ROTATION_REQUIRED"* ]]
  [[ "$output" == *"references/certificate-rotation.md"* ]]
}

@test "doctor does not report healthy when no TLS certificates were scanned" {
  local stub_dir="$TEST_TEMP_DIR/bin"
  mkdir -p "$stub_dir"
  write_empty_tls_ssh_stub "$stub_dir"

  run env PATH="$stub_dir:$PATH" SSH_STDIN_LOG="$TEST_TEMP_DIR/stdin" \
    bash "$ENTRY" doctor tec-l-1235033

  [ "$status" -eq 3 ]
  [[ "$output" == *"TLS_SCAN|none"* ]]
  [[ "$output" == *"VERDICT|CERT_SCAN_ERROR"* ]]
}

@test "doctor does not call leaf rotation the remedy for an expired CA" {
  local stub_dir="$TEST_TEMP_DIR/bin"
  mkdir -p "$stub_dir"
  write_ssh_stub "$stub_dir" OK EXPIRED

  run env PATH="$stub_dir:$PATH" SSH_LOG="$TEST_TEMP_DIR/ssh.log" \
    SSH_STDIN_LOG="$TEST_TEMP_DIR/stdin" bash "$ENTRY" doctor tec-l-1235033

  [ "$status" -eq 3 ]
  [[ "$output" == *"VERDICT|CA_ATTENTION"* ]]
  [[ "$output" != *"VERDICT|ROTATION_REQUIRED"* ]]
}

@test "doctor does not report healthy when the API readiness probe fails" {
  local stub_dir="$TEST_TEMP_DIR/bin"
  mkdir -p "$stub_dir"
  write_ssh_stub "$stub_dir" OK OK error

  run env PATH="$stub_dir:$PATH" SSH_LOG="$TEST_TEMP_DIR/ssh.log" \
    SSH_STDIN_LOG="$TEST_TEMP_DIR/stdin" bash "$ENTRY" doctor tec-l-1235033

  [ "$status" -eq 3 ]
  [[ "$output" == *"READYZ|error"* ]]
  [[ "$output" == *"VERDICT|UNHEALTHY"* ]]
}

@test "doctor distinguishes certificate parse errors from expiration" {
  local stub_dir="$TEST_TEMP_DIR/bin"
  mkdir -p "$stub_dir"
  write_ssh_stub "$stub_dir" SCAN_ERROR

  run env PATH="$stub_dir:$PATH" SSH_LOG="$TEST_TEMP_DIR/ssh.log" \
    SSH_STDIN_LOG="$TEST_TEMP_DIR/stdin" bash "$ENTRY" doctor tec-l-1235033

  [ "$status" -eq 3 ]
  [[ "$output" == *"VERDICT|CERT_SCAN_ERROR"* ]]
  [[ "$output" != *"VERDICT|ROTATION_REQUIRED"* ]]
}

@test "cert-status includes the failing signals used by its verdict" {
  local stub_dir="$TEST_TEMP_DIR/bin"
  mkdir -p "$stub_dir"
  write_empty_tls_ssh_stub "$stub_dir"

  run env PATH="$stub_dir:$PATH" SSH_STDIN_LOG="$TEST_TEMP_DIR/stdin" \
    bash "$ENTRY" cert-status tec-l-1235033

  [ "$status" -eq 3 ]
  [[ "$output" == *"SERVICE|active"* ]]
  [[ "$output" == *"READYZ|ok"* ]]
  [[ "$output" == *"TLS_SCAN|none"* ]]
  [[ "$output" == *"VERDICT|CERT_SCAN_ERROR"* ]]
}

@test "doctor fails closed when a successful TLS scan marker is missing" {
  local stub_dir="$TEST_TEMP_DIR/bin"
  mkdir -p "$stub_dir"

  cat > "$stub_dir/ssh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
cat > "$SSH_STDIN_LOG"
printf '%s\n' \
  'K3S|present|v1.32.6+k3s1' \
  'SERVICE|active' \
  'READYZ|ok' \
  'KUBECONFIG_MATCH|yes' \
  'CERT|client-admin.crt|leaf|OK|Jul 30 14:00:00 2027 GMT'
EOF
  chmod +x "$stub_dir/ssh"

  run env PATH="$stub_dir:$PATH" SSH_STDIN_LOG="$TEST_TEMP_DIR/stdin" \
    bash "$ENTRY" doctor tec-l-1235033

  [ "$status" -eq 3 ]
  [[ "$output" == *"VERDICT|CERT_SCAN_ERROR"* ]]
}

@test "doctor rejects an unrecognized leaf certificate state" {
  local stub_dir="$TEST_TEMP_DIR/bin"
  mkdir -p "$stub_dir"
  write_ssh_stub "$stub_dir" UNKNOWN

  run env PATH="$stub_dir:$PATH" SSH_LOG="$TEST_TEMP_DIR/ssh.log" \
    SSH_STDIN_LOG="$TEST_TEMP_DIR/stdin" bash "$ENTRY" doctor tec-l-1235033

  [ "$status" -eq 3 ]
  [[ "$output" == *"VERDICT|CERT_SCAN_ERROR"* ]]
  [[ "$output" != *"VERDICT|HEALTHY"* ]]
}

@test "doctor treats missing or mismatched kubeconfig parity as unhealthy" {
  local stub_dir="$TEST_TEMP_DIR/bin"
  local kubeconfig_state
  mkdir -p "$stub_dir"

  for kubeconfig_state in missing no; do
    write_ssh_stub "$stub_dir" OK OK ok "$kubeconfig_state"
    run env PATH="$stub_dir:$PATH" SSH_LOG="$TEST_TEMP_DIR/ssh.log" \
      SSH_STDIN_LOG="$TEST_TEMP_DIR/stdin" bash "$ENTRY" doctor tec-l-1235033

    [ "$status" -eq 3 ]
    [[ "$output" == *"KUBECONFIG_MATCH|$kubeconfig_state"* ]]
    [[ "$output" == *"VERDICT|UNHEALTHY"* ]]
  done
}

@test "doctor fails closed when the k3s version probe fails" {
  local stub_dir="$TEST_TEMP_DIR/bin"
  mkdir -p "$stub_dir"

  cat > "$stub_dir/ssh" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
cat > "$SSH_STDIN_LOG"
printf '%s\n' 'K3S|version-error'
EOF
  chmod +x "$stub_dir/ssh"

  run env PATH="$stub_dir:$PATH" SSH_STDIN_LOG="$TEST_TEMP_DIR/stdin" \
    bash "$ENTRY" doctor tec-l-1235033

  [ "$status" -eq 3 ]
  [[ "$output" == *"VERDICT|PROBE_ERROR"* ]]
}

@test "remote probe never promotes a user PATH k3s binary to root" {
  local stub_dir="$TEST_TEMP_DIR/bin"
  local marker="$TEST_TEMP_DIR/user-k3s-ran"
  mkdir -p "$stub_dir"

  cat > "$stub_dir/k3s" <<EOF
#!/usr/bin/env bash
touch "$marker"
EOF
  chmod +x "$stub_dir/k3s"

  run env PATH="$stub_dir:$PATH" bash "$REMOTE_PROBE"

  assert_success
  [[ "$output" == *"K3S|absent"* ]]
  [ ! -e "$marker" ]
}

@test "current control-plane failures outrank proactive rotation warnings" {
  local stub_dir="$TEST_TEMP_DIR/bin"
  mkdir -p "$stub_dir"
  write_ssh_stub "$stub_dir" ROTATE_SOON OK error yes

  run env PATH="$stub_dir:$PATH" SSH_LOG="$TEST_TEMP_DIR/ssh.log" \
    SSH_STDIN_LOG="$TEST_TEMP_DIR/stdin" bash "$ENTRY" doctor tec-l-1235033

  [ "$status" -eq 3 ]
  [[ "$output" == *"VERDICT|UNHEALTHY"* ]]
  [[ "$output" != *"VERDICT|ROTATION_SOON"* ]]
}
