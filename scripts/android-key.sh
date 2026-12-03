#!/usr/bin/env bash
# Keeps the Google Play UPLOAD key in the Supabase Vault (secret wd_android_upload_key).
#
#   scripts/android-key.sh save      # ~/.android/waterdrop-upload.{jks,pass} -> Vault
#   scripts/android-key.sh restore   # Vault -> ~/.android/waterdrop-upload.{jks,pass}
#
# Uses the service role (SUPABASE_SERVICE_ROLE_KEY, or injected by the HTTPS proxy).
# The key and password are never printed. Never commit them.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
set -a; . "$ROOT/.env.production"; set +a
URL="$VITE_SUPABASE_URL"; ANON="$VITE_SUPABASE_ANON_KEY"
AUTH=(); [ -n "${SUPABASE_SERVICE_ROLE_KEY:-}" ] && AUTH=(-H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY")
DIR="$HOME/.android"; JKS="$DIR/waterdrop-upload.jks"; PASS="$DIR/waterdrop-upload.pass"
NAME=wd_android_upload_key
umask 077
case "${1:-}" in
  save)
    BODY=$(mktemp)
    python3 - "$JKS" "$PASS" "$NAME" > "$BODY" <<'PY'
import base64, json, sys
jks, pw, name = sys.argv[1:]
value = json.dumps({"alias": "upload", "password": open(pw).read().strip(), "keystore_b64": base64.b64encode(open(jks, "rb").read()).decode()})
print(json.dumps({"p_name": name, "p_value": value, "p_description": "Waterdrop Play UPLOAD key (PKCS12 base64 + password, alias upload). Needed for every Play Store upload. Lost/leaked: request an upload key reset in Play Console."}))
PY
    curl -fsS -X POST "$URL/rest/v1/rpc/service_vault_put" -H "apikey: $ANON" "${AUTH[@]}" -H "Content-Type: application/json" --data-binary "@$BODY" >/dev/null
    rm -f "$BODY"; echo "Upload key saved to the Vault ($NAME)." ;;
  restore)
    mkdir -p "$DIR"
    curl -fsS -X POST "$URL/rest/v1/rpc/service_vault_get" -H "apikey: $ANON" "${AUTH[@]}" -H "Content-Type: application/json" \
      -d "{\"p_name\":\"$NAME\"}" | python3 -c '
import base64, json, sys
v = json.load(sys.stdin)
if not v: sys.exit("No upload key in the Vault")
d = json.loads(v)
open(sys.argv[1], "wb").write(base64.b64decode(d["keystore_b64"]))
open(sys.argv[2], "w").write(d["password"])' "$JKS" "$PASS"
    echo "Upload key restored to $JKS" ;;
  *) echo "usage: $0 save|restore" >&2; exit 2 ;;
esac
