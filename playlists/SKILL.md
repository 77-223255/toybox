---
name: playlists
description: 读取公开歌单/专辑的曲目表（Deezer、Apple Music、Bandcamp），输出统一曲目形状，喂给 netease match 就能搬进网易云。只负责「去哪儿拿」；「有什么」用 web_search / web_fetch 现查，不要写进代码。当需要把外部平台的歌单、专辑、Bandcamp 每日推荐搬进网易云时使用。
---

# playlists

一个零依赖 Node CLI：**给定 url 或 id，返回曲目表**。三个源，一个输出形状。要求 Node >= 26.15.1（入口会检查版本）。

```bash
node scripts/cli.mjs <command>
```

输出一个 JSON 对象；失败时 stderr 输出 `{"ok":false,"error":...}` 并 exit 1。

## 命令

| 命令 | 说明 |
| --- | --- |
| `sources` | 装了哪些源，以及能不能 `search` |
| `search <source> <term> [--limit 30]` | 按词搜歌单（deezer / apple；bandcamp 不支持） |
| `get <source> <id> [--limit 0]` | 一个歌单/专辑的全部曲目（`0` = 全部） |

`get` 接受完整 url 或短 id；bandcamp 还接受 `artist/album/<slug>` 简写。

## 曲目形状

```json
{ "name": "...", "artists": ["..."], "album": "...", "durationMs": 138386, "id": "..." }
```

拿不到的字段直接省略，绝不填 `""` / `0`。这个形状正是 `netease match` 吃的输入。

## 接网易云

```bash
# 看曲目
node scripts/cli.mjs get bandcamp intlanthem/album/dawning

# 直接搬进歌单（先 create 拿 id）
node scripts/cli.mjs get apple <pl.xxx> \
  | node ../netease/scripts/ncm-cli.mjs match --limit 12 --add <playlistId>
```

## 边界：发现 ≠ 插件

**插件不负责发现。**「今天 Bandcamp 的 Album of the Day 是哪张」「Apple Music 有没有 jungle 歌单」「这周 Essential Releases 是哪几张」——这些用 `web_search` / `web_fetch` 现查现答，不要写进源码，也不要加 feed 爬虫。

原因很实在：这些列表每周变、每次答案不同，写死就是负债；而 agent 搜一下就知道。

各源怎么找内容（供 agent 参考，都是人/搜索的活）：

- **Bandcamp**：`daily.bandcamp.com/album-of-the-day`（每天 1 张）、`/essential-releases`（每周五 7–10 张）、`/best-jazz` `/best-electronic` `/best-ambient` `/best-experimental` `/best-reissues` 等（每月）。`get` 用专辑页 url。
- **Apple Music**：编辑精选歌单全部免登录可读，`search <term>` 就能列；storefront 跟随 IP（中国区名字是中文），可用 `PLAYLISTS_STOREFRONT=us` 固定。
- **Deezer**：有正式 REST API，`search` 先按流派匹配 editorial charts，匹配不到退回收文本搜歌单。

## 坑

- **Bandcamp 的机器人规则是反的**：浏览器 UA 会收到 3 KB 的 `Client Challenge`，`curl/8.5.0` UA 反而拿到真页面。`readRelease()` 见到挑战页会自动换成 curl UA 重试。
- **Apple 页面很大**（约 2 MB/张），`get` 一次就把整张歌单读回来，250ms 间隔别并发。
- **Apple 的 `artistName` 会把四重奏压成一行**「A, B & C」，所以曲目艺人取 `subtitleLinks` 里的逐个名字。
- **Apple 曲目时长单位就是毫秒**，Deezer 是秒（源里已换算）。
- **代理**：`cli.mjs` 检测到 `HTTPS_PROXY` 会自己 re-exec 一次并打开 `NODE_USE_ENV_PROXY`，否则 Node 的 fetch 不认代理。
