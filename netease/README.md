# netease

一个零依赖的网易云音乐 CLI，作为 [Agent Skill](https://agentskills.io/specification) 提供给**任何** agent（pi / Claude Code / Codex / OpenCode / 自建 agent）。

搜索、读专辑/歌手/歌单/歌词，创建歌单、加歌、删歌、清空、改名。不播放、不下载音频。

- 纯 Node ESM，**零依赖、没有 `node_modules`、没有构建步骤** —— 拷过去就能跑（`package.json` 只声明 Node >= 26.15.1）
- 所有输出是 JSON，agent 直接解析
- 认证只依赖一个 cookie 文件，不需要浏览器自动化

## 安装

```bash
git clone https://github.com/77-223255/toybox.git
```

把目录软链到你的 agent 的 skills 目录（软链的好处：`git pull` 即更新）：

```bash
# pi
ln -s "$PWD/toybox/netease" ~/.pi/agent/skills/netease

# Claude Code
ln -s "$PWD/toybox/netease" ~/.claude/skills/netease

# Agent Skills 通用位置（Codex / OpenCode / 其它）
ln -s "$PWD/toybox/netease" ~/.agents/skills/netease
```

不需要 skill 机制的 agent，直接读 [`SKILL.md`](./SKILL.md) 当说明书，或把 `scripts/` 拷到任何地方调用。

不想留一份常驻 clone？也可以整目录拷过去（独立运行，不依赖 git）：

```bash
git clone --depth 1 https://github.com/77-223255/toybox.git /tmp/toybox
cp -r /tmp/toybox/netease ~/.pi/agent/skills/netease
rm -rf /tmp/toybox
```

更新就是把上面那三行再跑一次（`cp -r` 覆盖）。

## 认证

脚本按顺序找 cookie：

1. `NCM_COOKIE` 或 `MUSIC_U` 环境变量（`"MUSIC_U=...; __csrf=..."`）
2. `$NCM_SESSION` 指向的 json 文件
3. `~/.config/neteasecli/profiles/default/session.json`

```json
// ~/.config/neteasecli/profiles/default/session.json
{ "MUSIC_U": "…" }
```

**最短路径**：浏览器登录 <https://music.163.com/> → DevTools → Application → Cookies → 复制 `MUSIC_U` → 写进上面那个文件（`chmod 600`）。`MUSIC_U` 几个月过期，过期后接口报 `code 301`，重新导一次。

### 从浏览器自动导入（可选）

```bash
npm install -g neteasecli      # Windows / macOS / 原生 Chrome
neteasecli auth login          # 需先在浏览器登录 music.163.com
```

Linux + Chromium 有两处绕法：`neteasecli` 只找 `~/.config/google-chrome`（不看 `~/.config/chromium`），且 keyring 键名是 `application=chromium`；另外 `auth login --profile <path>` 会被全局 `--profile` 吃掉。绕过去：

```bash
npm install -g neteasecli
PKG="$(npm root -g)/neteasecli"
SECRET="$(secret-tool lookup application chromium)"   # Arch: libsecret

SWEET_COOKIE_CHROME_SAFE_STORAGE_PASSWORD="$SECRET" \
node --input-type=module -e "
import { getAuthManager } from '$PKG/dist/auth/manager.js';
await getAuthManager().importFromBrowser(process.env.HOME + '/.config/chromium/Default');
console.log('imported');
"
```

`secret-tool lookup application chromium` 应返回 24 字符 base64；为空说明 keyring 锁着或用了别的 password-store。此时用上面的手动方案 —— 永远可用，且不依赖任何 npm 包。

## 命令

```bash
cd scripts
node ncm-cli.mjs auth                     # 我是谁
node ncm-cli.mjs me                       # 账号 + 全部歌单
node ncm-cli.mjs search "椎名林檎" --type song --limit 5
node ncm-cli.mjs album 2108583            # 专辑 + 完整曲目
node ncm-cli.mjs artist 5285 --top 10
node ncm-cli.mjs playlist 18436577369      # 歌单 + 曲目
node ncm-cli.mjs songs 22654756 22654754   # 批量详情（含 popularity）
node ncm-cli.mjs lyrics 22654754           # 歌词 + 翻译
node ncm-cli.mjs match --file tracks.json  # 曲目 → 网易云 id（跨平台搬歌单的核心）
node ncm-cli.mjs artist-albums 22394       # 歌手全部专辑（带 id）
node ncm-cli.mjs album-sublist             # 我收藏的专辑
node ncm-cli.mjs album-sub 408947755       # 收藏专辑
node ncm-cli.mjs like 1954009044           # 点红心（--undo 取消）

node ncm-cli.mjs create "我的新歌单"
node ncm-cli.mjs add <playlistId> --file ids.json
node ncm-cli.mjs del <playlistId> 123 456
node ncm-cli.mjs clear <playlistId>
node ncm-cli.mjs rename <playlistId> "新名字"
```

`node ncm-cli.mjs help` 打印全部命令。

## 例：把一份榜单变成歌单

```bash
# 1. 找专辑
node ncm-cli.mjs search "RCサクセション Rhapsody" --type album --limit 1

# 2. 读曲目，取第一首
node ncm-cli.mjs album 2082676 | jq -r '.tracks[] | "\(.trackNumber)\t\(.id)\t\(.name)"'

# 3. 同一张专辑里挑热度最高的当代表作
node ncm-cli.mjs songs 22654756 22654754 | jq '.songs[] | {id,name,popularity}'

# 4. 建 + 灌
node ncm-cli.mjs create "日本摇滚百佳 · 一辑一首"
node ncm-cli.mjs add <playlistId> --file ids.json
```

## 输出约定

- 成功：`{"ok":true, ...}`；失败：stderr `{"ok":false,"error":"..."}` + exit 1
- `popularity` 是 0–100 的**相对**热度，只在同一张专辑内比较有意义（70 年代的盘整张都在 20–40）
- 写入后命令会重新读回歌单，`trackCount` 是上游的真实结果 —— 网易云写入有延迟，以读回为准
- 歌曲 ID / 专辑 ID / 歌单 ID 全部按字符串处理

## 已知限制

- `cloudsearch` 对「歌手 + 日文专辑名」的长 query 常给 0 条，脚本自动回落 `/search/get`；仍为 0 就拆短 query（`はっぴいえんど` → `Happy End`）
- `/album` 不返回曲目，必须用 `/v1/album`
- 单次 `playlist/manipulate/tracks` 上限约 200 首，脚本自动分批
- 追加的曲目会插到歌单**最前面**（逐首插到第 1 位），所以一次 `add` 一批 ids 出来是**倒序** —— 要正序就先 `clear` 再反序 `add`
- 接口有节流，默认请求间隔 180ms（`NCM_MIN_INTERVAL_MS`）
- 不提供删除歌单接口（避免误删）
- 搜索按 IP 限流，且不同接口不同命：POST `weapi/cloudsearch` 会被 405，GET `/api/cloudsearch` 与 `/api/search/suggest/web` 仍然可用，`search` 会自动走阶梯并在返回里标明 `rung`
- 红心没有批量接口，约 20 次后被限流；往「我喜欢的音乐」批量加歌会被风控撤销（`code 524`）

## License

MIT —— 见仓库根目录 [`LICENSE`](../LICENSE)。
