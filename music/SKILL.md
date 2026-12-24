---
name: music
description: 网易云音乐与外部歌单（Deezer / Apple Music / Bandcamp）的零依赖 Node CLI：搜索、读曲目/歌词、建/改歌单、加删歌、跨平台搬歌单。当用户要查网易云、点歌、整理歌单或搬外部歌单时使用。
---

# music

```bash
node scripts/music.mjs <command> [args] [--flags]
```

输出单个 JSON（`{"ok":true,...}`）；失败时 stderr 输出 `{"ok":false,"error":...}` 并 exit 1。需 Node >= 26.15.1。

**认证**：cookie 依次取 `$NCM_COOKIE`/`$MUSIC_U`、`$NCM_SESSION`、`~/.config/neteasecli/profiles/default/session.json`（`{"MUSIC_U":"..."}`）。`node scripts/music.mjs auth` 自检；`authed:false` 时只能公开查询（搜索、专辑、歌词、公开歌单），写操作需要登录。

## 命令

| 命令 | 说明 |
| --- | --- |
| `search <q> --type song\|album\|artist\|playlist --limit 10` | 网易云搜索，带本次通道 `rung` |
| `match --file tracks.json [--limit 12] [--add <pid>] [--out f]` | 曲目→网易云 id；`misses` 带最佳候选与分数 |
| `album <id>` / `artist <id> --top 10` / `artist-albums <id>` | 专辑+曲目 / 歌手+热门曲 / 歌手全部专辑 |
| `playlist <id> [--limit n]` / `me` | 歌单 / 账号与自己的歌单 |
| `songs <id...> \| --file ids.json` / `lyrics <id>` | 批量详情（`popularity` 0–100）/ 歌词+翻译 |
| `create <name> [--private]` | 建歌单，返回 `id` 与链接 |
| `add\|del <pid> <id...> \| --file ids.json` / `clear <pid>` / `rename <pid> <name>` | 增删 / 清空 / 改名 |
| `like <id...> [--undo]` / `album-sub <id...>` / `album-sublist` | 红心 / 收藏专辑 / 已收藏 |
| `sources` / `find <source> <term> [--limit 30]` / `get <source> <id> [--limit 0]` | 外部源：deezer / apple / bandcamp（`find` 仅 deezer、apple） |

`get` 输出曲目形状 `{ name, artists[], album?, durationMs?, id? }`（缺的字段省略），可直接喂给 `match`。`--file` 接受 `["id",...]` 或 `{"ids":[...]}`。

## 流程

- **按清单建歌单**：`search --type album` 找 `albumId` → `album` 取曲目 → `songs` 看 `popularity` → 汇总去重 → `create` → `add --file`。
- **搬外部歌单**：`find`/`get` → `match --file list.json --out matched.json` 看 `misses` → `create` → `match --file list.json --add <pid>`（自动反转成正序）。
- **搬专辑收藏**：`artist-albums` → 按名/年/曲目数在本地配 → `album-sub`（几乎不限流）。

## 坑

- **限流是常态**：搜索自动走 POST→GET→suggest 阶梯并记住 `rung`；红心约 20 首后被限；默认请求间隔 180ms（`NCM_MIN_INTERVAL_MS`），别并发。`405`/`-460` 等约 60s 或换网络。
- **搜索会漏**：混排长 query 常 0 条，拆短或换英文名再搜。`popularity` 只在同一张专辑内可比。
- **写入**：`add` 单批 200 首自动分批；新歌插到最前（`match --add` 已反转）；`502`=已在歌单。`code 301/-462`=登录失效；`album-sub` 的 `401`=专辑下架/版权锁定，跳过。
- **外部源**：Bandcamp 自动换 curl UA 绕挑战页；Apple 页面约 2MB 别并发；`HTTPS_PROXY` 会自动 re-exec 打开 `NODE_USE_ENV_PROXY`。发现新歌单用 web_search / web_fetch 现查，不要写爬虫。
- **不要做**：不下载音频、不绕过付费/版权/地区限制、不动其它歌单、不擅自 `clear` 已有内容的歌单；没有删歌单接口。
