#!/usr/bin/env bash
# Hush — 本地打包（固定扩展 ID）
#
# 用法：./pack.sh
#   1) 先把当前 Omarchy 主题色烤进 src/netease/omarchy-theme.js（theme-sync.sh）
#   2) 用签名私钥打包 src/ 成 hush.crx（扩展 ID 保持不变）
#      私钥不入库：从 $HUSH_KEY 或 ~/.local/share/hush/hush.pem 读取
#   3) 校验扩展 ID == jndhkadbocnhdlfpidbcckjboegmhpkp
#   4) 顺带生成 hush.zip（“加载已解压”备用）
set -euo pipefail
cd "$(dirname "$0")"

# 玻璃 / 强调色的底色来自桌面主题：每次打包前重新烤一次，
# 这样拖进浏览器的 CRX 一定和当前主题一致（theme-sync 缺主题时会退回兜底值，不会失败）
bash ./theme-sync.sh

SRC="src"
EXPECTED_ID="jndhkadbocnhdlfpidbcckjboegmhpkp"
# 签名私钥不入库：公开仓库里泄露 = 别人能用同一扩展 ID 签名。
# 查找顺序：$HUSH_KEY → ./keys/hush.pem → ~/.local/share/hush/hush.pem
KEY=""
for cand in "${HUSH_KEY:-}" "keys/hush.pem" "$HOME/.local/share/hush/hush.pem"; do
  if [ -n "$cand" ] && [ -f "$cand" ]; then KEY="$cand"; break; fi
done
case "$KEY" in
  "") echo "缺少签名私钥。设置 HUSH_KEY=/path/to/hush.pem，或放到 ~/.local/share/hush/hush.pem" >&2; exit 1 ;;
  /*) KEY_ABS="$KEY" ;;
  *)  KEY_ABS="$PWD/$KEY" ;;
esac
PROFILE="/tmp/cr-pack-profile"

CHROME="$(command -v chromium || command -v chromium-browser || command -v google-chrome || command -v google-chrome-stable || true)"
[ -n "$CHROME" ] || { echo "找不到 chromium / google-chrome / google-chrome-stable" >&2; exit 1; }
[ -d "$SRC" ] || { echo "缺少源码目录 $SRC" >&2; exit 1; }

# ── preflight：manifest 引用的运行时文件必须都在 ──
# 之前只靠「打包成功」判断，结果 manifest 引用了未入库的生成物时，
# 包能打出来但装不上（Chrome 会拒绝加载整个扩展）。
python3 - "$SRC" <<'PYCHK'
import json, os, sys
src = sys.argv[1]
m = json.load(open(os.path.join(src, 'manifest.json')))
need = []
for cs in m.get('content_scripts', []):
    need += cs.get('js', [])
need.append(m.get('action', {}).get('default_popup', ''))
need += list(m.get('icons', {}).values())
di = m.get('action', {}).get('default_icon')
need += list(di.values()) if isinstance(di, dict) else [di or '']
# popup.html 自己的子资源（<script src> 与 CSS 里的 url(...)）也要在，
# 否则包能打出来、popup 里那张彩图 404 / util.js 没加载 → 主题变量全空。
popup = m.get('action', {}).get('default_popup')
if popup and os.path.isfile(os.path.join(src, popup)):
    html = open(os.path.join(src, popup), encoding='utf-8').read()
    import re as _re
    for ref in _re.findall(r'(?:src|href)="([^"#:]+)"', html):
        need.append(os.path.join(os.path.dirname(popup), ref))
    for ref in _re.findall(r"url\('([^)'#:]+)'\)", html):
        need.append(os.path.join(os.path.dirname(popup), ref))

missing = [p for p in need if p and not os.path.isfile(os.path.join(src, p))]
if missing:
    print('manifest 引用了不存在的文件：' + ', '.join(missing), file=sys.stderr)
    sys.exit(1)
PYCHK

# 私钥绝不能进包（注释里提醒过，但脚本一直没落实）
if grep -rl "BEGIN.*PRIVATE KEY" "$SRC" >/dev/null 2>&1; then
  echo "$SRC 里有私钥文件，拒绝打包" >&2
  exit 1
fi

rm -f src.crx hush.crx hush.zip

# 独立的 user-data-dir：避免被正在运行的 chromium 实例转发而静默不做事。
# 输出进日志：失败时把日志打出来，不然只知道「没生成」。
PACK_LOG="$(mktemp)"
"$CHROME" --user-data-dir="$PROFILE" --no-first-run --no-default-browser-check \
  --pack-extension="$PWD/$SRC" --pack-extension-key="$KEY_ABS" >"$PACK_LOG" 2>&1 || true

if [ ! -f src.crx ]; then
  echo "打包失败：没有生成 src.crx" >&2
  tail -20 "$PACK_LOG" >&2
  rm -f "$PACK_LOG"
  exit 1
fi
rm -f "$PACK_LOG"
mv -f src.crx hush.crx

# 由公钥 DER 推导扩展 ID，核对是否还是老 ID
ID="$(python3 - "$KEY_ABS" <<'PY'
import hashlib, subprocess, sys
der = subprocess.check_output(
    ["openssl", "rsa", "-in", sys.argv[1], "-pubout", "-outform", "DER"],
    stderr=subprocess.DEVNULL,
)
h = hashlib.sha256(der).hexdigest()[:32]
print("".join(chr(ord("a") + int(c, 16)) for c in h))
PY
)"
if [ "$ID" != "$EXPECTED_ID" ]; then
  echo "扩展 ID 不匹配：$ID（应为 $EXPECTED_ID）" >&2
  exit 1
fi
echo "扩展 ID OK: $ID"

if command -v zip >/dev/null 2>&1; then
  # -X：不写 mtime，两次构建字节一致；排除编辑器垃圾与私钥
  (cd "$SRC" && zip -qrX ../hush.zip . -x '.*' '*.pem' '*.DS_Store')
else
  echo "（未安装 zip，跳过 hush.zip）" >&2
fi

echo "生成："
ls -lh hush.crx hush.zip 2>/dev/null || ls -lh hush.crx
