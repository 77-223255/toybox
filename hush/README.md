# Hush

Hush 是个人自用的 Chrome MV3 扩展：把网易云音乐和 Hacker News 上烦人的部分按下去。
工具栏 popup 只有两个独立开关（红 = 网易云，橙 = HN），状态各存一份，没有设置项。

## 网易云音乐（所有 `music.163.com` 页面；主场景 `/st/webplayer`）

- Apple Music 风深色配色：近黑底、近黑卡片，强调色取当前封面色（兜底为 Omarchy 主题 accent）。
- 侧栏、顶栏（返回 + 搜索）、底栏平时收进屏幕边缘，鼠标靠近左边缘 / 顶部中间的返回+搜索区 / 底部才滑出；
  玻璃材质的底色与描边来自当前 Omarchy 主题。
- 整页背景是随封面变色的 amlbg WebGL mesh：播放时流动，暂停冻结。
- 全屏播放页只留一个居中的静止方形封面，歌词和右侧信息隐藏；Esc 退出（找不到隐藏的退出按钮时才回退点底栏小封面），
  ← / → 切歌，↓ 播放 / 暂停（焦点在输入框里时不劫持方向键）。
- 进度条、爱心、正在播放指示、音量条和主界面品牌色都取当前封面色。
- 侧栏栏目、页面 tab、表头、搜索页前缀等静态中文 UI 自动换成英文（歌名 / 专辑名、按钮 tooltip 等动态内容不动）。
- 隐藏推荐等侧栏栏目、logo、账户区、评论/分享标记、粘性操作条、进度条上的高潮标记点；
  专辑 / 歌曲页的收藏按钮以及 SQ / VIP 标识保留（其它页面只保证不误伤它们）。

## Hacker News（`https://news.ycombinator.com`）

- 整站深色 + 大字号；保留顶部 `#ff6600` 导航条和品牌橙链接。

## 打包 / 安装

源码在 `src/`，无构建步骤。本地打包：

```bash
cd hush
./pack.sh
```

`pack.sh` 会先同步当前 Omarchy 主题色，再打包成 `hush.crx` 并校验扩展 ID；装了 `zip` 时还会生成 `hush.zip`（“加载已解压”备用）。
打开 `chrome://extensions` → 开发者模式 → 把 `hush.crx` 拖进去即可安装。

扩展 ID 固定为 `jndhkadbocnhdlfpidbcckjboegmhpkp`，由签名私钥决定，
所以同 ID 的新 CRX 可以直接拖入覆盖升级。私钥放在 `~/.local/share/hush/hush.pem`
（`chmod 600`）、`./keys/hush.pem`（已 gitignore）或用 `HUSH_KEY` 指定；CRX / ZIP 不入库。

## 许可证

其余代码为 MIT；`src/vendor/amlbg.js` 为 AGPL-3.0-only，许可证全文见 `src/vendor/amlbg.LICENSE`。
