#!/usr/bin/env bash
set -euo pipefail

TOTAL_STAGES=5
STAGE_INDEX=0
say() { printf '  %s\n' "$1"; }
step() { printf '  • %s\n' "$1"; }
note() { printf '  %s\n' "$1"; }
warn() { printf '  WARNING: %s\n' "$1" >&2; }
banner() { printf '\n%s — %s stages\n' "$1" "$TOTAL_STAGES"; }
stage() { STAGE_INDEX=$((STAGE_INDEX + 1)); printf '\n[%s/%s] %s\n' "$STAGE_INDEX" "$TOTAL_STAGES" "$1"; }
pause() { printf '  %s ' "${1:-Press Enter to continue}"; read -r _ || true; }
confirm() { local reply=""; printf '  %s [y/N] ' "$1"; read -r reply || true; [[ "$reply" =~ ^[Yy] ]]; }
ask() { local key="$1" prompt="$2" input; printf '  %s: ' "$prompt"; read -r input || true; printf -v "$key" '%s' "$input"; }
finish() { printf '\nSetup complete.\n'; }

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPOSITORY_ROOT="$(cd "$SCRIPT_DIR/../../../.." && pwd)"
SOURCE="$SCRIPT_DIR/verifier.py"
TARGET="/usr/local/libexec/customer-defect-triage-authority-verifier"
ALLOWED_SIGNERS_TARGET="/usr/local/etc/customer-defect-triage/outer-dispatch-allowed-signers"
PRINCIPAL="customer-defect-triage-outer-dispatch"
NAMESPACE="customer-defect-triage-outer-dispatch-v1"

banner "Customer defect triage authority verifier"
stage "Preflight exact source"
say "Validate the committed verifier before requesting root authority."
cd "$REPOSITORY_ROOT"
/usr/bin/python3 -I -S -c 'import sys; compile(open(sys.argv[1], encoding="utf-8").read(), sys.argv[1], "exec")' "$SOURCE"
npx vitest run \
  skills/customer-defect-triage/scripts/test/authorityVerifier/verifier.test.mjs \
  skills/customer-defect-triage/scripts/test/authorityVerifier/stage6Browser.test.mjs \
  skills/customer-defect-triage/scripts/test/authorityVerifier/jenkins.test.mjs
SOURCE_SHA256="$(/usr/bin/shasum -a 256 "$SOURCE" | /usr/bin/awk '{print $1}')"
note "Committed source SHA-256: $SOURCE_SHA256"
pause "Review the hash, then continue."

stage "Validate the outer-dispatch public key"
ask OUTER_DISPATCH_PUBLIC_KEY "Path to the OpenSSH Ed25519 public-key file"
[[ -f "$OUTER_DISPATCH_PUBLIC_KEY" ]] || { warn "Public-key file does not exist."; exit 1; }
/usr/bin/python3 -I -S -c 'import base64,sys; p=open(sys.argv[1],encoding="ascii").read().strip().split(); assert len(p)>=2 and p[0]=="ssh-ed25519"; b=base64.b64decode(p[1],validate=True); n=int.from_bytes(b[:4],"big"); k=4+n; m=int.from_bytes(b[k:k+4],"big"); assert b[4:k]==b"ssh-ed25519" and m==32 and len(b)==k+4+m and b[k+4:] != b"\x01"+b"\0"*31' "$OUTER_DISPATCH_PUBLIC_KEY" || {
  warn "The supplied key is not a non-identity OpenSSH Ed25519 public key."; exit 1;
}
ALLOWED_SIGNERS_SOURCE="$(mktemp)"
trap '/bin/rm -f "$ALLOWED_SIGNERS_SOURCE"' EXIT
/usr/bin/awk -v p="$PRINCIPAL" -v n="$NAMESPACE" 'NR == 1 { print p " namespaces=\"" n "\" " $1 " " $2 }' "$OUTER_DISPATCH_PUBLIC_KEY" > "$ALLOWED_SIGNERS_SOURCE"
ask OUTER_DISPATCH_PROOF_PAYLOAD "Path to the canonical signed proof payload"
ask OUTER_DISPATCH_PROOF_SIGNATURE "Path to its armored SSHSIG signature"
[[ -f "$OUTER_DISPATCH_PROOF_PAYLOAD" && -f "$OUTER_DISPATCH_PROOF_SIGNATURE" ]] || { warn "Signed proof files are required."; exit 1; }
/usr/bin/ssh-keygen -Y verify -f "$ALLOWED_SIGNERS_SOURCE" -I "$PRINCIPAL" -n "$NAMESPACE" \
  -s "$OUTER_DISPATCH_PROOF_SIGNATURE" < "$OUTER_DISPATCH_PROOF_PAYLOAD" >/dev/null || {
  warn "The supplied key cannot verify the fixed-namespace proof."; exit 1;
}

stage "Create root-owned destinations"
step "Confirm sudo may create root-owned verifier and pinned-key directories."
confirm "Create or normalize the root-owned destination directories?" || { warn "Installation cancelled."; exit 1; }
sudo /usr/bin/install -d -o root -g wheel -m 0755 /usr/local/libexec
sudo /usr/bin/install -d -o root -g wheel -m 0755 /usr/local/etc/customer-defect-triage

stage "Install verifier and allowed signers"
confirm "Install $TARGET and $ALLOWED_SIGNERS_TARGET?" || { warn "Installation cancelled."; exit 1; }
sudo /usr/bin/install -o root -g wheel -m 0555 "$SOURCE" "$TARGET"
sudo /usr/bin/install -o root -g wheel -m 0444 "$ALLOWED_SIGNERS_SOURCE" "$ALLOWED_SIGNERS_TARGET"
TARGET_SHA256="$(/usr/bin/shasum -a 256 "$TARGET" | /usr/bin/awk '{print $1}')"
[[ "$TARGET_SHA256" == "$SOURCE_SHA256" ]]
[[ "$(/usr/bin/stat -f '%Su:%Sg:%Lp' "$TARGET")" == "root:wheel:555" ]]
[[ "$(/usr/bin/stat -f '%Su:%Sg:%Lp' "$ALLOWED_SIGNERS_TARGET")" == "root:wheel:444" ]]
for ancestor in /usr /usr/local /usr/local/etc /usr/local/etc/customer-defect-triage; do
  [[ "$(/usr/bin/stat -f '%Su' "$ancestor")" == "root" ]] &&
    [[ -n "$(/usr/bin/find -L "$ancestor" -maxdepth 0 -type d ! -perm -022 -print)" ]] || {
    warn "Authority ancestor is not root-owned and non-writable: $ancestor"; exit 1;
  }
done

stage "Verify installed trust boundary"
[[ "$(/usr/bin/shasum -a 256 "$TARGET" | /usr/bin/awk '{print $1}')" == "$SOURCE_SHA256" ]]
/usr/bin/ssh-keygen -Y verify -f "$ALLOWED_SIGNERS_TARGET" -I "$PRINCIPAL" -n "$NAMESPACE" \
  -s "$OUTER_DISPATCH_PROOF_SIGNATURE" < "$OUTER_DISPATCH_PROOF_PAYLOAD" >/dev/null
step "The verifier and exact allowed-signers record are root-owned, immutable, and protocol-verified."
note "Installed SHA-256: $TARGET_SHA256"
finish
