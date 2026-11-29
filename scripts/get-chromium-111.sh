#!/usr/bin/env bash
# Downloads a pinned Chromium 111 build (the board's frozen WebView engine) from the
# official snapshot bucket, verifies it and caches it outside the repo. Prints the
# executable path; playwright.config.ts finds it there (or via CHROMIUM_111_PATH).
#
# Pins: revision, GCS md5 and size (read from the bucket's object metadata), and the
# SHA-256 of the zip. A platform with an empty SHA-256 pin is trusted on the GCS md5
# alone for its first download, and the script prints the SHA-256 to commit here.
set -euo pipefail

BUCKET=https://storage.googleapis.com/chromium-browser-snapshots
CACHE="${DAYLIGHT_CACHE:-$HOME/.cache/daylight}/chromium-111"

# All revisions are at or below 1097615, the Chrome 111 branch point (111.0.5563.0).
case "$(uname -s)-$(uname -m)" in
  Darwin-x86_64) PLAT=Mac;       REV=1097561; ZIP=chrome-mac.zip
                 MD5=yxjwl2g6qpyn4B0RI972sw==; SIZE=132876673; SHA256=071ac5c5b08137379a50112fdff3b88593de2f83fac3ddc0a9146951af6419fa
                 EXE=chrome-mac/Chromium.app/Contents/MacOS/Chromium ;;
  Darwin-arm64)  PLAT=Mac_Arm;   REV=1097594; ZIP=chrome-mac.zip
                 MD5=coJPCwc+Fy8duPUmvyMrCQ==; SIZE=121230259; SHA256=e5f29a0dc4862d3e54023bf4e3d81de350aa7e7841d597bf7ad66fc27c895b4e
                 EXE=chrome-mac/Chromium.app/Contents/MacOS/Chromium ;;
  Linux-x86_64)  PLAT=Linux_x64; REV=1097615; ZIP=chrome-linux.zip
                 MD5=UyV7xHcXGCORKeMEhA1PMQ==; SIZE=170922930; SHA256=""
                 EXE=chrome-linux/chrome ;;
  *) echo "No pinned Chromium 111 build for $(uname -s)-$(uname -m)" >&2; exit 1 ;;
esac

DIR="$CACHE/$PLAT-$REV"
if [[ -x "$DIR/$EXE" ]]; then echo "$DIR/$EXE"; exit 0; fi
[[ -z "${DAYLIGHT_OFFLINE:-}" ]] || { echo "Not cached: $DIR/$EXE" >&2; exit 1; }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
echo "Downloading Chromium $PLAT r$REV ($SIZE bytes)..." >&2
curl -fL --retry 3 -o "$TMP/$ZIP" "$BUCKET/$PLAT/$REV/$ZIP"

[[ "$(wc -c < "$TMP/$ZIP" | tr -d ' ')" == "$SIZE" ]] || { echo "Size mismatch" >&2; exit 1; }
got_md5="$(openssl dgst -md5 -binary "$TMP/$ZIP" | openssl base64)"
[[ "$got_md5" == "$MD5" ]] || { echo "MD5 mismatch: $got_md5" >&2; exit 1; }
got_sha="$(shasum -a 256 "$TMP/$ZIP" | cut -d' ' -f1)"
if [[ -z "$SHA256" ]]; then
  echo "No SHA-256 pinned for $PLAT; GCS md5 matched. Pin it in $0: SHA256=$got_sha" >&2
elif [[ "$got_sha" != "$SHA256" ]]; then
  echo "SHA-256 mismatch: $got_sha" >&2; exit 1
fi

mkdir -p "$DIR"
unzip -q "$TMP/$ZIP" -d "$DIR"
echo "$DIR/$EXE"
