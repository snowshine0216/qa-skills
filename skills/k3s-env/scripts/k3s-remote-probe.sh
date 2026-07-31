#!/usr/bin/env bash
set -u -o pipefail

K3S_BIN=/usr/local/bin/k3s
OPENSSL_BIN=/usr/bin/openssl
SUDO_BIN=/usr/bin/sudo

if [ ! -x "$K3S_BIN" ]; then
  printf '%s\n' 'K3S|absent'
  exit 0
fi

if ! K3S_VERSION="$("$K3S_BIN" --version 2>/dev/null)" || [ -z "$K3S_VERSION" ]; then
  printf '%s\n' 'K3S|version-error'
  exit 0
fi
K3S_VERSION="${K3S_VERSION%%$'\n'*}"
printf 'K3S|present|%s\n' "$K3S_VERSION"
printf 'SERVICE|%s\n' "$(/usr/bin/systemctl is-active k3s 2>/dev/null || printf '%s' unknown)"

if [ ! -x "$SUDO_BIN" ] || ! "$SUDO_BIN" -n /usr/bin/true 2>/dev/null; then
  printf '%s\n' 'PRIVILEGE|sudo-required'
  exit 0
fi

if READYZ_OUTPUT="$("$SUDO_BIN" -n "$K3S_BIN" kubectl --request-timeout=10s get --raw=/readyz 2>/dev/null)" \
  && [ "$READYZ_OUTPUT" = ok ]; then
  printf '%s\n' 'READYZ|ok'
else
  printf '%s\n' 'READYZ|error'
fi

USER_KUBECONFIG="${HOME}/.kube/config"
if [ ! -f "$USER_KUBECONFIG" ]; then
  printf '%s\n' 'KUBECONFIG_MATCH|missing'
else
  SERVER_CREDENTIALS="$(
    "$SUDO_BIN" -n /usr/bin/awk \
      '/^[[:space:]]*(client-certificate-data|client-key-data):/ { gsub(/^[[:space:]]+/, ""); print }' \
      /etc/rancher/k3s/k3s.yaml | /usr/bin/sort
  )"
  USER_CREDENTIALS="$(
    /usr/bin/awk \
      '/^[[:space:]]*(client-certificate-data|client-key-data):/ { gsub(/^[[:space:]]+/, ""); print }' \
      "$USER_KUBECONFIG" | /usr/bin/sort
  )"
  if [ -n "$SERVER_CREDENTIALS" ] && [ "$SERVER_CREDENTIALS" = "$USER_CREDENTIALS" ]; then
    printf '%s\n' 'KUBECONFIG_MATCH|yes'
  else
    printf '%s\n' 'KUBECONFIG_MATCH|no'
  fi
fi

if ! CERTIFICATE_PATHS="$("$SUDO_BIN" -n /usr/bin/find /var/lib/rancher/k3s/server/tls -type f -name '*.crt' -print 2>/dev/null)"; then
  printf '%s\n' 'TLS_SCAN|error'
  exit 0
fi
if [ -z "$CERTIFICATE_PATHS" ]; then
  printf '%s\n' 'TLS_SCAN|none'
  exit 0
fi
if [ ! -x "$OPENSSL_BIN" ]; then
  printf '%s\n' 'TLS_SCAN|openssl-missing'
  exit 0
fi

printf '%s\n' 'TLS_SCAN|ok'
while IFS= read -r certificate; do
  name="${certificate##*/}"
  case "$name" in *ca.crt|*ca.nochain.crt) kind=ca ;; *) kind=leaf ;; esac
  if ! enddate_line="$("$SUDO_BIN" -n "$OPENSSL_BIN" x509 -in "$certificate" -noout -enddate 2>/dev/null)" \
    || [[ "$enddate_line" != notAfter=* ]]; then
    state=SCAN_ERROR
    enddate=unavailable
  elif ! "$SUDO_BIN" -n "$OPENSSL_BIN" x509 -checkend 0 -in "$certificate" -noout >/dev/null 2>&1; then
    state=EXPIRED
    enddate="${enddate_line#notAfter=}"
  elif ! "$SUDO_BIN" -n "$OPENSSL_BIN" x509 -checkend 10368000 -in "$certificate" -noout >/dev/null 2>&1; then
    state=ROTATE_SOON
    enddate="${enddate_line#notAfter=}"
  else
    state=OK
    enddate="${enddate_line#notAfter=}"
  fi
  printf 'CERT|%s|%s|%s|%s\n' "$name" "$kind" "$state" "$enddate"
done <<< "$CERTIFICATE_PATHS"
