#!/usr/bin/env bash
# CA certificate fetch for the Library apps (sourced by ios.sh and android.sh after env.sh).
# Test servers such as tec-l-*.labs.microstrategy.com chain to "MicroStrategy Root Certificate
# Authority"; a simulator or emulator must trust it before the app can reach the server.

CA_CERT_URL="${QA_MOBILE_CA_CERT_URL:-https://iosota.microstrategy.com/ota/ota.crt}"

# Prints the local path of a verified CA certificate. $1 = --cert path (optional).
fetch_ca_cert() {
  local cert="${1:-}" dir="$BUILDS_ROOT/certs"
  if [ -z "$cert" ]; then
    mkdir -p "$dir"; cert="$dir/$(basename "$CA_CERT_URL")"
    curl -fsS -m 30 -o "$cert" "$CA_CERT_URL" || die "could not download $CA_CERT_URL"
  fi
  [ -s "$cert" ] || die "no certificate at $cert"
  openssl x509 -in "$cert" -noout -ext basicConstraints 2>/dev/null | grep -q 'CA:TRUE' \
    || die "$cert is not a PEM CA certificate (CA:TRUE)"
  info "CA: $(openssl x509 -in "$cert" -noout -subject) | $(openssl x509 -in "$cert" -noout -fingerprint -sha256)"
  printf '%s\n' "$cert"
}

# Library link from --url; dies on a missing or non-http URL.
library_link() {
  [ -n "${1:-}" ] || die "pass --url <Library URL or .../app/config/<applicationId>>"
  mobile_library_deeplink "$1" || die "--url must start with http:// or https:// (got: $1)"
}
