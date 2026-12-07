# AGENTS.md — 给下一个 agent 的硬约束

- 只支持 `music.163.com`（功能围绕 `/st/webplayer`）与 `news.ycombinator.com`；不要加站点，也不要加 Systems Approach / Learn 的功能。
- 无构建步骤，`src/` 直接打包。`manifest.json` 规定注入顺序，同一站点共享 isolated world 全局作用域：同一注入页内常量名不能重复（网易云与 HN 是两套内容脚本，可同名）；不要引入 ES module / 打包器。
- 不要改 `src/vendor/amlbg.js`；`amlbg.LICENSE` 必须随它一起分发。
- 站点 CSS Modules 类名带哈希、会随构建变化：只用稳定 ID、未混淆语义类名或类名前缀（如 `[class*="Bar_"]`），不要写完整哈希类名。
- `theme.js` 的 `skinCss()` 是模板字符串：注释里不要写反引号，否则样式表会被截断。改完跑 `node --check` 与 `skinCss()` 长度冒烟构建。
- 全屏判定与退场时间线在 `player.js` 的 `VINYL_LEAVE_*`。`body.vinyl-mode` 会被站点在 hover 时摘掉，封面在动画中可能 0×0，不要拿它当唯一状态源或立刻撤类。
- 不要用 `TreeWalker` 全页遍历；用 `querySelectorAll` + 幂等写入。
- `chrome.storage` key 只有 `netease-hider-enabled` / `hn-hider-enabled`，唯一来源在 `util.js` 的 `HUSH_KEYS`；另有 `netease-hider-mirror` / `hush-hn-mirror` 两个 localStorage 镜像只用于首帧预判。改名同样会让用户丢设置。网易云全部效果共用一个开关，不要加第二个。
- popup 只有两个无文字 ON/OFF 磁贴，撑满、1px 细线分隔；不要加文字、复选框或设置项。加站点时才追加 `.tile`。
- 不做自动跳转 / 模拟点击；例外只有方向键点播放控制键、Esc 点那个被隐藏的退出全屏按钮（找不到就点底栏小封面）。
- Hacker News 的 `#ff6600` 顶栏必须保留，不要给所有 `#hnmain td` 设背景。
- `pack.sh` 必须用签名私钥（`$HUSH_KEY` → `./keys/hush.pem` → `~/.local/share/hush/hush.pem`）保持扩展 ID；`src/` 内不能有 `.pem`，crx / zip 不入库。
- `omarchy-theme.js` 与 `assets/tile-color.jpg` 是生成物：改生成器（`theme-sync.sh` / `tools/gen-popup-art.py`），别直接改产物。
- 改选择器前先在页面跑 `tools/diagnose.js` / `tools/diagnose-netease.js` 确认真实 DOM。
