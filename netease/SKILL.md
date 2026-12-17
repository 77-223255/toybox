---
name: netease
description: 网易云音乐通用操作：搜索歌曲/专辑/歌手/歌单，读专辑曲目、歌手热门曲、歌单内容、歌词，以及创建歌单、加歌、删歌、清空、改名。单个零依赖 Node CLI，任何 agent 都能直接调用。当用户要求查网易云、点歌、整理/创建/编辑网易云歌单时使用。
---

# 网易云音乐（netease）

一个零依赖的 Node CLI，把网易云音乐网页接口包成 13 个命令。不播放、不下载音频，只读写数据与歌单。

```bash
node scripts/ncm-cli.mjs <command> [args] [--flags]
```

所有命令输出**一个 JSON 对象**（stdout），失败时 stderr 输出 `{"ok":false,"error":...}` 并 exit 1。

## 0. 自检

```bash
node --version                 # 需要 >= 26.15.1（内置 fetch/crypto）
node scripts/ncm-cli.mjs auth   # {"authed":true,"uid":...,"nickname":...}
```

`authed:false` 时只能做公开查询（搜索、专辑、歌词、公开歌单），**不能**建歌单/加歌。认证见 [`README.md`](./README.md#认证)。

## 1. 查

| 命令 | 说明 |
| --- | --- |
| `search <query> --type song\|album\|artist\|playlist --limit 10` | 搜索，返回 `items[]`（歌带 `popularity`），并带上本次走的通道 `rung` |
| `match --file tracks.json` | **把曲目解析成网易云 id**（算法见 §6）；`--limit 12 --add <playlistId> --out file`，也可从 stdin 读 |
| `album <albumId>` | 专辑元信息 + 完整曲目（按碟序，带 `trackNumber`） |
| `artist <artistId> --top 10` | 歌手信息 + 热门曲 |
| `artist-albums <artistId>` | 歌手全部专辑（含 id / 年份 / 曲目数）——抓专辑最省接口的一条路 |
| `album-sublist` | 自己收藏的专辑（含 id） |
| `playlist <playlistId>` | 歌单元信息 + 全部曲目（`--limit n` 截断） |
| `songs <id...>` / `--file ids.json` | 批量取歌详情，含 `popularity`（0–100） |
| `lyrics <songId>` | 原文 + 中文翻译（LRC） |
| `me` | 当前账号 + 自己的全部歌单（含 ID、曲目数） |

## 2. 写（需登录）

| 命令 | 说明 |
| --- | --- |
| `create <name> [--private]` | 建歌单，返回新 `id` 与链接 |
| `add <playlistId> <songId...>` / `--file ids.json` | 追加歌曲（自动按 200 首分批） |
| `like <songId...>` | 点红心（`--undo` 取消）。连续约 20 首后被限流 |
| `album-sub <albumId...>` | 收藏专辑（`code 401` = 专辑下架 / 版权锁定，跳过即可） |
| `del <playlistId> <songId...>` / `--file ids.json` | 移除歌曲 |
| `clear <playlistId>` | 清空歌单所有曲目 |
| `rename <playlistId> <name>` | 改名 |

`--file` 接受 `["123","456"]` 或 `{"ids":["123","456"]}`。写完后命令会重新读取歌单，返回真实 `trackCount` —— 上游写入有延迟，以读回的曲目数为准。

## 3. 典型流程

**按清单建歌单**（例如「某榜单 100 张专辑」）：

1. `search "<歌手> <专辑>" --type album` 找到 `albumId`（搜不到就只用专辑名再搜一次）
2. `album <albumId>` 拿曲目 → 取 `trackNumber === 1` 的曲子
3. `songs <该专辑全部 id>` 读 `popularity` → 取热度最高的一首当代表作
4. 汇总去重（同一 id 只留一次），写进 `ids.json`
5. `create "<歌单名>"` → `add <playlistId> --file ids.json`
6. 汇报：歌单链接 + 曲目数 + 缺失项

**编辑已有歌单**：`me` 找 ID → `playlist <id>` 看现状 → `add` / `del` / `rename`

**从别的平台搬一整个歌单**：

1. `node ../playlists/scripts/cli.mjs sources` → 看有哪些源
2. `node ../playlists/scripts/cli.mjs get deezer <id> > list.json`
3. `node scripts/ncm-cli.mjs match --file list.json --out matched.json` → 看 `misses` 决定要不要人工补
4. 建 + 灌一条命令搞定：`node scripts/ncm-cli.mjs create "名字"` → `match --file list.json --add <playlistId>`

**搬专辑收藏**：对每个艺人 `artist-albums <artistId>` 取专辑 id → 按名字 / 年份 / 曲目数在本地配 `album-sub <albumId...>`。比逐张搜专辑省几十倍接口，而且 `album-sub` 几乎不限流。。

## 4. 限流是常态，不是异常

网易云按 IP 限流，而且**不是所有接口一起限**。同一次爆发里（实测）：

| 接口 | 形式 | 被限流时 |
| --- | --- | --- |
| `/weapi/cloudsearch/pc` | POST | `405 操作频繁` |
| `/weapi/search/get` | POST | `405` / `-460 网络环境存在风险` |
| `/api/cloudsearch/pc` | GET | **仍然 200** |
| `/api/search/suggest/web` | GET | **仍然 200** |
| `/api/artist/albums/<id>` | GET | 不受搜索限流影响，可连着抓 |
| `/api/radio/like` | GET | 约 20 次后 `405` / `code 500` |
| `/api/playlist/manipulate/tracks` | POST | 很宽，200 首一批也没事 |
| `/api/album/sub` | POST | 很宽（实测 260 张连发无阻） |

所以 `search` 走**阶梯**：POST cloudsearch → GET cloudsearch → GET search/get → GET suggest。遇到 `405` / `-460` 只等一次冷却就换下一条通道，并且**记住下一条**，后面的请求不再重新撞墙。返回里的 `rung` 就是这次用的哪条。

红心没有批量接口：往「我喜欢的音乐」里塞歌会被风控直接撤销（`code 524 当前环境异常，已取消喜欢`），只能一首一首 `radio/like`，慢且会卡。批量红心请让用户在 App 里多选加红心。

## 5. 坑

- **搜索会漏**：`cloudsearch` 对「歌手 + 日文专辑名」这种混排长 query 常常给 0 条；仍为 0 时把 query 拆短（只留专辑名、或换英文团名，如 `はっぴいえんど` → `Happy End`）。
- **专辑详情必须用 `/v1/album`**：`/album` 不返回曲目。
- **`popularity` 是相对热度 0–100**，跨年代不可比（70 年代盘往往只有 20–40），只在同一张专辑内比较。
- **单次 `manipulate/tracks` 上限约 200 首**，脚本已分批；不要自己拼一个 1000 的数组。
- **`code 301` / `-462` = 登录态失效**，重新导入 `MUSIC_U`。
- **接口有节流**：默认请求间隔 180ms（`NCM_MIN_INTERVAL_MS`），别并发轰炸。
- **新歌会插到最前**：`add` 一批 ids 出来的歌单是倒序（网易云逐首插到第 1 位）。要按清单正序排，先把 ids 反转再追加，`match --add` 已经自动做了。
- **加歌返回 `502` = 这首歌已在歌单里**（不是失败）。
- **歌单只认 ID**：歌单名可以随时改，别用名字定位。
- **没有删歌单接口**：不提供删除，避免误删用户数据。

## 6. `match` —— 跨平台搬歌单的算法

`playlists` 工具吐出的曲目形状（`{ name, artists, album, durationMs, id }`）就是这里要吃的：

```bash
node ../playlists/scripts/cli.mjs get deezer 5958115324 \
  | node scripts/ncm-cli.mjs match --limit 12 --add <playlistId>
```

判断两条同名录音是不是同一首，**光比标题 + 时长会错**：`East of the Sun` 既是 Monk 四重奏也是 Sinatra 与 Tommy Dorsey，标题和长度都一样。所以打分看四个维度：

1. **艺人 id（最强）**：先把歌手解析成网易云 artist id 并缓存，命中 id 直接算 1。字符串在这件事上不可靠——YMO 在网易云记作「イエロー・マジック・オーケストラ」，`YELLOW MAGIC ORCHESTRA` 的字符串相似度是 0，而 id 是同一个。
2. **标题**：字符 bigram 的 Dice 系数，先剥掉 `- Remastered 2009`、`(Deluxe Edition)`、`(feat. …)` 这类版本 / 客串尾巴（`Remix`、`Live` 不剥）。
3. **时长**：两条录音的指纹，差 60 秒基本就是另一条。
4. **专辑名**：艺人署名为 0 时（罗马字 / 汉字互转、合辑署名）用它兜底。

接受规则（`verdict()`）刻意保守：**宁可报 miss 也不写错**。标题近似必须有艺人佐证；只有时长吻合且专辑也吻合时，才允许「艺人署名不同」。miss 里带最佳候选和每个维度的分数，方便人工复核。

实测：Deezer 50 首爵士歌单的前 8 首，6 首通过，2 首是真正的 Live 版本（时长差 199 秒）被正确拒掉。

## 7. 不要做

- 不下载音频、不转发付费链接、不绕过会员/版权/地区限制
- 不动用户其它歌单，也不改红心
- 不擅自 `clear` 一个已有内容的歌单（除非用户明确要求「整批换掉」）
