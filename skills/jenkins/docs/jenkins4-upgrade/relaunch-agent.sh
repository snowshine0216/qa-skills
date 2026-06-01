#!/bin/bash
# Provision Temurin 21 (per-OS/arch) and (re)launch one or more Jenkins inbound agents
# on Java 21 via webSocket + nohup. Each arg: "NAME|SECRET|AGENTDIR|WORKDIR"
# AGENTDIR = cwd holding agent.jar; WORKDIR = remoting -workDir (often same).
set -u
CTRL='http://tec-l-1081462.labs.microstrategy.com:8080'
HOME_JDK="$HOME/jdk21"
OS=$(uname -s); ARCH=$(uname -m)
AURL=""
if [ "$OS" = "Linux" ]; then
  JAVA_BIN="$HOME_JDK/bin/java"
  [ "$ARCH" = "x86_64" ] && AURL="https://api.adoptium.net/v3/binary/latest/21/ga/linux/x64/jdk/hotspot/normal/eclipse"
  [ "$ARCH" = "aarch64" ] && AURL="https://api.adoptium.net/v3/binary/latest/21/ga/linux/aarch64/jdk/hotspot/normal/eclipse"
elif [ "$OS" = "Darwin" ]; then
  JAVA_BIN="$HOME_JDK/Contents/Home/bin/java"
  [ "$ARCH" = "arm64" ] && AURL="https://api.adoptium.net/v3/binary/latest/21/ga/mac/aarch64/jdk/hotspot/normal/eclipse"
  [ "$ARCH" = "x86_64" ] && AURL="https://api.adoptium.net/v3/binary/latest/21/ga/mac/x64/jdk/hotspot/normal/eclipse"
fi
[ -z "$AURL" ] && { echo "Unsupported OS/ARCH $OS/$ARCH"; exit 9; }

if "$JAVA_BIN" -version 2>&1 | grep -q 'version "21'; then
  echo "JDK21 present: $("$JAVA_BIN" -version 2>&1 | head -1)"
else
  echo "Downloading Temurin 21 ($OS/$ARCH)..."
  curl -fL --retry 2 -m 360 -o /tmp/jdk21.tgz "$AURL" || { echo "JDK DOWNLOAD FAILED"; exit 2; }
  rm -rf "$HOME_JDK"; mkdir -p "$HOME_JDK"
  tar -xzf /tmp/jdk21.tgz -C "$HOME_JDK" --strip-components=1 || { echo "EXTRACT FAILED"; exit 3; }
  rm -f /tmp/jdk21.tgz
  [ "$OS" = "Darwin" ] && xattr -dr com.apple.quarantine "$HOME_JDK" 2>/dev/null || true
  echo "Installed: $("$JAVA_BIN" -version 2>&1 | head -1)"
fi

for entry in "$@"; do
  IFS='|' read -r NAME SECRET ADIR WDIR <<< "$entry"
  echo "=== $NAME  (agentDir=$ADIR workDir=$WDIR) ==="
  mkdir -p "$ADIR" "$WDIR"
  ( cd "$ADIR" && curl -fsS -m 120 -O "$CTRL/jnlpJars/agent.jar" ) \
    && echo "  agent.jar refreshed ($(wc -c < "$ADIR/agent.jar" | tr -d ' ') bytes)" \
    || { echo "  agent.jar DL FAILED -> skip"; continue; }
  # --add-opens: EnvInject's onOnline master-env-var setter uses reflection into
  # java.base internals; Java 17+ strong encapsulation blocks it without these,
  # throwing InaccessibleObjectException on every agent connect.
  printf '#!/bin/bash\ncd "%s"\nnohup "%s" --add-opens java.base/java.lang=ALL-UNNAMED --add-opens java.base/java.lang.reflect=ALL-UNNAMED --add-opens java.base/java.util=ALL-UNNAMED -jar agent.jar -url %s/ -secret %s -name "%s" -webSocket -workDir "%s" >> "%s/nohup-jdk21.out" 2>&1 &\n' \
    "$ADIR" "$JAVA_BIN" "$CTRL" "$SECRET" "$NAME" "$WDIR" "$ADIR" > "$ADIR/connect-jdk21.sh"
  chmod +x "$ADIR/connect-jdk21.sh"
  if pkill -f "agent.jar.*-name $NAME" 2>/dev/null; then echo "  killed old proc"; else echo "  no old proc matched"; fi
  sleep 2
  bash "$ADIR/connect-jdk21.sh"
  sleep 5
  P=$(pgrep -f "agent.jar.*-name $NAME" | head -1)
  if [ -n "$P" ]; then echo "  STARTED pid=$P"; tail -n 3 "$ADIR/nohup-jdk21.out" 2>/dev/null | sed 's/^/    /'; else echo "  NOT RUNNING"; fi
done
echo "HOST DONE: $(hostname) ($OS/$ARCH)"
