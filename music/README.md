# music

一个零依赖的 Node CLI + [Agent Skill](https://agentskills.io/specification)，把两件事收进一个入口：

- **网易云音乐**：搜索、专辑/歌手/歌单/歌词，建歌单、加删歌、改名、红心、收藏专辑
- **外部歌单**：读 Deezer / Apple Music / Bandcamp 的公开歌单与专辑，喂给 `match` 跨平台搬进网易云

不播放、不下载音频。纯 Node ESM（Node >= 26.15.1），没有 `node_modules`、没有构建步骤；所有命令输出 JSON。

## 安装

```bash
git clone https://github.com/77-223255/toybox.git
ln -s "$PWD/toybox/music" ~/.pi/agent/skills/music          # pi
ln -s "$PWD/toybox/music" ~/.agents/skills/music           # Agent Skills 通用位置
```

也可以直接拷目录（不依赖常驻 clone）：`cp -r toybox/music ~/.pi/agent/skills/music`。

## 认证

脚本按顺序找 cookie：

1. `NCM_COOKIE` 或 `MUSIC_U` 环境变量（`"MUSIC_U=...; __csrf=..."`）
2. `$NCM_SESSION` 指向的 json 文件
3. `~/.config/neteasecli/profiles/default/session.json`（`{"MUSIC_U":"..."}`，`chmod 600`）

浏览器登录 <https://music.163.com/> → DevTools → Application → Cookies → 复制 `MUSIC_U` 写进上面的文件。`MUSIC_U` 过期后接口报 `code 301`，重新导一次。

## 用法

```bash
node scripts/music.mjs help
node scripts/music.mjs auth
node scripts/music.mjs search "椎名林檎" --type song --limit 5
node scripts/music.mjs album 2108583
node scripts/music.mjs playlist 18436577369
node scripts/music.mjs lyrics 22654754

node scripts/music.mjs sources
node scripts/music.mjs find deezer "jazz" --limit 10
node scripts/music.mjs get bandcamp intlanthem/album/dawning
node scripts/music.mjs get apple <pl.xxx> | node scripts/music.mjs match --add <playlistId>
```

全部命令、流程与坑见 [`SKILL.md`](./SKILL.md)。

## 输出约定

- 成功 `{"ok":true, ...}`；失败 stderr `{"ok":false,"error":"..."}` + exit 1
- `popularity` 是 0–100 的相对热度，只在同一张专辑内比较
- 写入后会重新读回歌单，`trackCount` 是上游真实结果
- 所有 ID 按字符串处理

## 已知限制

- 网易云按 IP 限流且不同接口不同命：`search` 自动走 POST→GET→suggest 阶梯（返回 `rung`）
- `add` 单批约 200 首（自动分批），新歌插到最前；`match --add` 已自动反转
- 红心约 20 首后被限流；批量红心请在 App 里操作
- 不提供删除歌单接口（避免误删）
- 外部源不负责「发现」：每日推荐、编辑精选等用 web_search / web_fetch 现查

## License

MIT —— 见仓库根目录 [`LICENSE`](../LICENSE)。
