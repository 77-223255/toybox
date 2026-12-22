# AGENTS.md — 给下一个 agent 的硬约束

- 只支持 `music.163.com`（功能围绕 `/st/webplayer`）与 `news.ycombinator.com`；不要加站点，也不要加 Systems Approach / Learn 的功能。
- 无构建步骤，`src/` 直接打包。`manifest.json` 规定注入顺序，同页共享 isolated world 全局作用域，常量名不能重复；不要引入 ES module / 打包器。
- 不要改 `src/vendor/amlbg.js`；`amlbg.LICENSE` 必须随它一起分发。
- 站点 CSS Modules 类名带哈希、会随构建变化：只用稳定 ID、未混淆语义类名或类名前缀（如 `[class*="Bar_"]`），不要写完整哈希类名。
- `theme.js` 的 `skinCss()` 是模板字符串：注释里不要写反引号，否则样式表会被截断。改完跑 `node --check` 与 `skinCss()` 冒烟构建。
- 全屏判定与退场时间线在 `player.js` 的 `VINYL_LEAVE_*`；`body.vinyl-mode` 会被站点在 hover 时摘掉，封面在动画中可能 0×0，不要拿它当唯一状态源或立刻撤类。
- 不要用 `TreeWalker` 全页遍历；用 `querySelectorAll` + 幂等写入。
- 站点的 `[class*="RightContainer"]` 写死了 `flex: 1 0 852px; width: 852px`（窗口 <852 会把右侧裁掉）；Hush 改成 `flex: 1 1 auto; width: auto; min-width: 0`，别删。
- 内容脚本跑在 `document_start`：`document.documentElement` / `document.body` 可能还是 null。`enable()` 要等根元素（`enableWait`），依赖 body 的节点 / 测量必须由 `syncUi()` 重试，不能 `if (!document.body) return;` 一走了之。
- `chrome.storage` key 只有 `netease-hider-enabled` / `hn-hider-enabled`（唯一来源 `util.js` 的 `HUSH_KEYS`）；`netease-hider-mirror` / `hush-hn-mirror` 两个 localStorage 镜像只用于首帧预判，改名会让用户丢设置；网易云全部效果共用一个开关。
- 首页（`#page_pc_home`）只藏**直系子节点**（`#page_pc_home > *`），不要改成 `display:none` 整页：站点 keep-alive 卸载页面时节点自然消失，不用判断路由。用户只要一片亮色背景，不要封面、不要算法拼贴、不要交互。首页背景走单独亮档（`applyBackdropTuning()` 里 `homePageActive()`，几乎不压暗）；进出首页的换档点在 `boot.js` 的 `syncCover()`（轻路径也会走），别只挂在全量 `syncUi()` 里。
- 全屏没有任何可见箭头/按钮、也没有屏幕边缘热区：交互全部在封面上——点封面 = 播放 / 暂停；按住封面向左拖 = 下一首，向右拖 = 上一首，向下拖 = 退出全屏。阈值用视口比例 clamp（水平约 48~140px、垂直约 16~170px，小窗口按视口 13% 缩放）或轻甩速度判定；`hush-vinyl-dragging` / `hush-vinyl-armed` / `hush-vinyl-deal-*` + html 上的 `--hush-vinyl-dx/dy/rot` 驱动照片倾斜 / 位移 / 光晕 / 新封面入场。静止时封面必须端正不倾斜。
- 全屏封面保持悬浮无框（软阴影 + 很淡的封面色外发光 + 1px 内高光），不要在封面外再加边框 / 卡纸框 / 热区点击层。
- 全屏里鼠标靠近顶部居中搜索区时 `.hush-header-show` 让顶栏（返回 + 搜索）滑出：全屏的 `VinylPageContainer` 是 `z-index: 1000`，顶栏在 `hush-vinyl-active.hush-header-show` 下必须 `z-index: 1005` + `visibility: visible`（盖掉 `should-hide-under-vinyl-mode` 的 hidden），否则输入框看得见但点不到。
- 全屏底栏**不能 `display:none`**：`pickPlayerButton()` 靠 `isLaidOut` 挑按钮，藏掉布局会弄死键盘 ↓ / ← / → 和封面手势触发的站点控制键；只能「透明 + `pointer-events: none`」。popup 只有两个无文字 ON/OFF 磁贴，撑满、1px 细线分隔；不要加文字、复选框或设置项，加站点时才追加 `.tile`。不做自动跳转 / 模拟点击；例外只有方向键 / Space（↑ 全屏开关也点底栏小封面）/ 全屏封面手势点站点控制键、点封面切播放暂停、Esc 点隐藏的退出全屏按钮（找不到就点底栏小封面）。
- Hacker News 的 `#ff6600` 顶栏必须保留，不要给所有 `#hnmain td` 设背景；全站字体只有一处：`theme.js` 的 `FONT_STACK` = `system-ui, sans-serif`（Chrome 的系统字体），改字体别在别处写 `font-family`。
- `pack.sh` 必须用签名私钥（`$HUSH_KEY` → `./keys/hush.pem` → `~/.local/share/hush/hush.pem`）保持扩展 ID；`src/` 内不能有 `.pem`，crx / zip 不入库。`omarchy-theme.js` 与 `assets/tile-color.jpg` 是生成物，改生成器（`theme-sync.sh` / `tools/gen-popup-art.py`），别直接改产物；改选择器前先跑 `tools/diagnose.js` / `tools/diagnose-netease.js` 确认真实 DOM。
