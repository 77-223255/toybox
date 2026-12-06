// Hush — 播放器层
// 全屏（纯享）状态判定、chrome 热区自动显隐、Esc 退出全屏、方向键控制。

// 全屏判定（封面可见 = 全屏）。全屏页和普通页共用同一套 amlbg mesh，
// 所以这里只维护 <html> 上的类 + 底栏度量 + 背景配色档位。
let vinylActive = false;
let vinylObserver = null;
let vinylTargets = [];
const vinylVisibleMap = new WeakMap();
// 音乐封面 VinylCoverContainer / 播客（声音）封面 VoiceCoverContainer
const COVER_SELECTOR = '[class*="VinylCoverContainer"], [class*="VoiceCoverContainer"]';

// 真正的状态切换（同步）。进全屏走它；退全屏走下面带延迟的 scheduleVinylActive。
function applyVinylActive(active) {
  if (active === vinylActive) return;
  vinylActive = active;
  // 用我们自己维护的类驱动全屏底栏样式（站点会在 hover 退出按钮时摘掉 body.vinyl-mode）
  document.documentElement.classList.toggle('hush-vinyl-active', active);
  if (active) {
    updateVinylBarMetrics();
  } else {
    hideChrome();
  }
  applyBackdropTuning();
}

// 全屏是「进快退慢」：
//   进 —— 站点一点小封面就同步把 body.vinyl-mode 挂上，MutationObserver 是 microtask，
//        回调在下一帧渲染前跑完，所以普通页那一屏（歌单序号、时间数字、卡片）会被
//        在**画出来之前**就 visibility:hidden，不会出现「闪一下再消失」的残留。
//        IntersectionObserver 要等布局/交叉计算，慢好几帧，正是之前数字会停留一会儿的原因。
//   退 —— 延迟 300ms 再收，避开进场/退场动画期间封面 0×0 的抖动，防止背景闪黑。
let vinylOffTimer = 0;
// 退出全屏时先挂上：普通页内容立刻淡入（藏在全屏封面的淡出后面），
// 300ms 后再撤掉全屏布局类，避免那一帧整页重绘在封面消失后才发生。
const VINYL_LEAVING_CLASS = 'hush-vinyl-leaving';
function scheduleVinylActive(active) {
  const html = document.documentElement;
  if (active) {
    if (vinylOffTimer) {
      clearTimeout(vinylOffTimer);
      vinylOffTimer = 0;
    }
    html.classList.remove(VINYL_LEAVING_CLASS);
    applyVinylActive(true);
    return;
  }
  if (!vinylActive || vinylOffTimer) return;
  html.classList.add(VINYL_LEAVING_CLASS);
  // 配色跟着页面一起淡回去（不等 300ms 后撤类那一帧才"啪"地变色）
  applyBackdropTuning(false);
  vinylOffTimer = window.setTimeout(() => {
    vinylOffTimer = 0;
    applyVinylActive(false);
    document.documentElement.classList.remove(VINYL_LEAVING_CLASS);
  }, 300);
}

// body.vinyl-mode 一出现就同步跟进（见上面「进快退慢」）
let vinylModeObserver = null;
function ensureVinylModeWatcher() {
  if (vinylModeObserver || !document.body) return;
  vinylModeObserver = new MutationObserver(() => {
    if (document.body.classList.contains('vinyl-mode')) scheduleVinylActive(true);
  });
  vinylModeObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
}

function stopVinylModeWatcher() {
  if (vinylModeObserver) {
    vinylModeObserver.disconnect();
    vinylModeObserver = null;
  }
}

// 用 IntersectionObserver 判断全屏封面是否可见：全屏播放器在普通页常驻但 0×0，
// 可见性变化会回调，无需每秒 getBoundingClientRect（避免强制布局）。
// 音乐 / 播客两种封面容器都观察。
function coverEls() {
  return Array.prototype.slice.call(document.querySelectorAll(COVER_SELECTOR));
}

function ensureVinylObserver() {
  ensureVinylModeWatcher();
  const els = coverEls();
  if (!observerStale(vinylObserver, vinylTargets, els)) return;
  if (vinylObserver) vinylObserver.disconnect();
  vinylObserver = null;
  vinylTargets = els;
  if (vinylActive) updateVinylBarMetrics(); // 只在重建这一支里量，别每 400ms 强制布局
  if (!els.length) {
    // 封面容器被整棵移除（路由切走）= 已经离开全屏页；不补这一下会卡在
    // hush-vinyl-active：正文 visibility:hidden、底栏 display:none，只能刷新。
    if (vinylActive) scheduleVinylActive(false);
    return;
  }
  vinylObserver = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      vinylVisibleMap.set(e.target, e.isIntersecting && e.boundingClientRect.width > 0);
    });
    let any = false;
    vinylTargets.forEach((el) => { if (vinylVisibleMap.get(el)) any = true; });
    scheduleVinylActive(any);
  });
  els.forEach((el) => vinylObserver.observe(el));
}

function stopVinylObserver() {
  if (vinylObserver) {
    vinylObserver.disconnect();
    vinylObserver = null;
  }
  stopVinylModeWatcher();
  if (vinylOffTimer) {
    clearTimeout(vinylOffTimer);
    vinylOffTimer = 0;
  }
  vinylTargets = [];
  vinylActive = false;
  document.documentElement.classList.remove('hush-vinyl-active', VINYL_LEAVING_CLASS);
  applyBackdropTuning(); // 配色从「全屏档」切回「普通页档」
}

// ─────────────────────────────────────────────────────────────
// 鼠标热区：全屏底栏 / 普通底栏 / 侧边栏的「自动隐藏 + 靠近才出来」
// 只切 <html> 上的 class，具体隐藏 / 过渡规则在 SKIN_CSS。
//   .hush-vinyl-bar-show  全屏底栏控制键（视口底部 ~120px）
//   .hush-bar-show        普通底栏（视口底部 ~96px）
//   .hush-sidebar-show    侧边栏抽屉（左边缘 12px 热区；已展开时在侧栏范围内保持）
// ─────────────────────────────────────────────────────────────
const VINYL_BAR_CLASS = 'hush-vinyl-bar-show';
const VINYL_BAR_ZONE = 120; // px：视口底部多高算「靠近」（全屏底栏）
const BAR_CLASS = 'hush-bar-show';
const BAR_ZONE = 96; // px：视口底部多高算「靠近」（普通底栏）
const SIDEBAR_CLASS = 'hush-sidebar-show';
const SIDEBAR_EDGE = 12; // px：左边缘唤出热区宽度
const SIDEBAR_HOLD = 210; // px：展开后鼠标在这个宽度内不收起（侧栏 202 + 阴影）
const HEADER_CLASS = 'hush-header-show';
const HEADER_EDGE = 12; // px：顶部唤出热区高度
const HEADER_HOLD = 80; // px：展开后鼠标在这个高度内不收起（顶栏 72）
// 顶栏热区只覆盖「返回键 + 搜索框」那一段（居中），不是整条顶边：鼠标戳到左上角 /
// 右上角不该把搜索条叫出来。展开后左右各放宽 160px，免得手一抖就收回去。
const HEADER_SPAN_PAD = 24;
const HEADER_SPAN_PAD_OPEN = 160;
let headerSpanCache = null;
// 热区监听句柄（startHotZones / stopHotZones 共用）
let hotZoneHandler = null;
let hotZoneRaf = 0;

// 路由切换会整块重挂 HeaderRow / 搜索框，而缓存只按视口宽度失效，
// 于是顶栏热区可能永远停在旧坐标上（只有顶栏叫不出来，很难复现）。
// 由 boot.js 的 400ms 同步调用：只有「HeaderRow 换了个元素」才作废缓存，
// 这样热区不会每 400ms 重新强制布局一次。
let headerRowEl = null;

function syncHeaderSpanTarget() {
  const el = document.querySelector('[class*="HeaderRow"]');
  if (el !== headerRowEl) {
    headerRowEl = el;
    headerSpanCache = null;
  }
}

// 缓存既要防「每帧重扫」（全屏页没有 HeaderRow，永远量不到），
// 又要防「坐标永久过期」（侧栏展开、返回键后挂载都会让顶栏位移，而元素身份没变）。
// 所以：量到了缓存 2s，量不到缓存 500ms。一次 getBoundingClientRect 很便宜。
const HEADER_SPAN_TTL_MEASURED = 2000;
const HEADER_SPAN_TTL_MISS = 500;

function headerSpan() {
  const w = window.innerWidth;
  const ttl = headerSpanCache && headerSpanCache.measured ? HEADER_SPAN_TTL_MEASURED : HEADER_SPAN_TTL_MISS;
  const fresh = headerSpanCache && w === headerSpanCache.w && Date.now() - headerSpanCache.at < ttl;
  if (fresh) return headerSpanCache;
  let left = w / 2 - 200;
  let right = w / 2 + 200;
  let measured = false;
  const sw = document.querySelector('[class*="HeaderRow"] [class*="SearchWrapper"]');
  if (sw) {
    const r = sw.getBoundingClientRect();
    if (r.width > 80) {
      left = r.left;
      right = r.right;
      measured = true;
    }
  }
  const back = document.querySelector('[class*="HeaderRow"] > [class*="HistoryIconBackground"]');
  if (back) {
    const b = back.getBoundingClientRect();
    if (b.width > 8) {
      left = Math.min(left, b.left);
      measured = true;
    }
  }
  headerSpanCache = { left, right, w, measured, at: Date.now() };
  return headerSpanCache;
}

// 量一下底栏实际高度，写进 CSS 变量，供进度条下移用
function updateVinylBarMetrics() {
  const bar = document.querySelector('[class*="VinylPageBarWrapper"]');
  if (!bar) return;
  const h = Math.round(bar.getBoundingClientRect().height);
  if (h > 0) document.documentElement.style.setProperty('--hush-vinyl-bar-h', h + 'px');
}

// 鼠标离开窗口：全部收起
function hideChrome() {
  if (hotZoneRaf) {
    cancelAnimationFrame(hotZoneRaf);
    hotZoneRaf = 0;
  }
  headerSpanCache = null;
  document.documentElement.classList.remove(VINYL_BAR_CLASS, BAR_CLASS, SIDEBAR_CLASS, HEADER_CLASS);
}

function startHotZones() {
  if (hotZoneHandler) return;
  updateVinylBarMetrics();
  hotZoneHandler = (e) => {
    if (hotZoneRaf) return;
    hotZoneRaf = requestAnimationFrame(() => {
      hotZoneRaf = 0;
      const html = document.documentElement;
      const vinyl = html.classList.contains('hush-vinyl-active');
      // 全屏底栏：只在全屏时才有意义（CSS 里也限定了，但别在普通页乱加类）
      html.classList.toggle(VINYL_BAR_CLASS, vinyl && e.clientY >= window.innerHeight - VINYL_BAR_ZONE);
      // 普通底栏：全屏时不用（全屏底栏有自己的）；拖动进度条时不要收起来
      const nearBar = e.clientY >= window.innerHeight - BAR_ZONE || e.buttons !== 0;
      html.classList.toggle(BAR_CLASS, !vinyl && nearBar);
      // 侧边栏：已展开时只要鼠标还在侧栏范围内就不收，避免手一抖就闪掉
      const sidebarOpen = html.classList.contains(SIDEBAR_CLASS);
      const nearSidebar = e.clientX <= (sidebarOpen ? SIDEBAR_HOLD : SIDEBAR_EDGE);
      html.classList.toggle(SIDEBAR_CLASS, !vinyl && nearSidebar);
      // 顶栏：热区 = 「返回键 + 搜索框」那一段（居中），不是整条顶边；
      // 已展开时左右放宽一些、高度放宽到 HEADER_HOLD，在搜索框里打字时别收走
      const headerOpen = html.classList.contains(HEADER_CLASS);
      const span = headerSpan();
      const spanPad = headerOpen ? HEADER_SPAN_PAD_OPEN : HEADER_SPAN_PAD;
      const inSpan = e.clientX >= span.left - spanPad && e.clientX <= span.right + spanPad;
      const nearHeader = inSpan && e.clientY <= (headerOpen ? HEADER_HOLD : HEADER_EDGE);
      const typing = !!(document.activeElement && document.activeElement.closest &&
        document.activeElement.closest('[class*="HeaderRow"]'));
      // 侧边栏展开时顶栏让位（左上角同时够到两者时只出侧边栏，不然返回键/搜索框会压在栏目名上）
      const showHeader = html.classList.contains(SIDEBAR_CLASS) ? !!typing : (nearHeader || typing);
      html.classList.toggle(HEADER_CLASS, !vinyl && showHeader);
    });
  };
  document.addEventListener('mousemove', hotZoneHandler, { passive: true });
  document.documentElement.addEventListener('mouseleave', hideChrome);
  window.addEventListener('resize', updateVinylBarMetrics, { passive: true });
}

function stopHotZones() {
  if (hotZoneHandler) {
    document.removeEventListener('mousemove', hotZoneHandler);
    document.documentElement.removeEventListener('mouseleave', hideChrome);
    window.removeEventListener('resize', updateVinylBarMetrics);
    hotZoneHandler = null;
  }
  hideChrome();
}

// ─────────────────────────────────────────────────────────────
// 退出全屏：左上角「退出全屏纯享」按钮在 CSS 里已隐藏（用户不要），
// 但站点没有其它纯鼠标入口（Esc 站点自己也不处理），所以补一个 Esc：
// 全屏时按 Esc = 点那个隐藏的站点按钮；找不到按钮就点底栏小封面（站点自带的切换入口）。
// 按钮只是 display:none，仍在 DOM 里，程序化 click 能触发站点自己的处理。
// ─────────────────────────────────────────────────────────────
const EXIT_BUTTON_SELECTOR = '.page-header .close button, [title="退出全屏纯享"]';
const MINI_COVER_SELECTOR = '[class*="vinylImgCls"]';

function exitVinylFullscreen() {
  if (!document.documentElement.classList.contains('hush-vinyl-active')) return false;
  const btn = document.querySelector(EXIT_BUTTON_SELECTOR);
  if (btn) {
    btn.click();
    return true;
  }
  const cover = document.querySelector(MINI_COVER_SELECTOR);
  if (cover) {
    cover.click();
    return true;
  }
  return false;
}

// ─────────────────────────────────────────────────────────────
// 键盘控制：↓ 播放 / 暂停，← 上一首，→ 下一首（全屏时 Esc 退出全屏）
// 底栏与全屏（纯享）底栏各有一套控制键，用的都是稳定标识，不是哈希类名：
//   播放/暂停：button.play-pause-btn（站点自己的 id 是 #btn_pc_minibar_play，两套底栏共用）
//   上一首 / 下一首：图标库类名 .cmd-icon-pre / .cmd-icon-next
// 全屏时普通底栏被 SKIN_CSS 隐藏，按 getBoundingClientRect 选当前真正在页面上的那套；
// 焦点在输入框 / 可编辑区域时不劫持方向键（搜索框里要能移动光标）。
// ─────────────────────────────────────────────────────────────
const PLAYER_KEYS = {
  ArrowDown: 'playPause',
  ArrowLeft: 'prev',
  ArrowRight: 'next',
  Escape: 'exitVinyl',
};
const PLAY_PAUSE_SELECTOR = 'button.play-pause-btn, [id="btn_pc_minibar_play"]';
const PREV_SELECTOR = '[class*="DefaultBarWrapper"] .cmd-icon-pre, [class*="VinylPageBarWrapper"] .cmd-icon-pre';
const NEXT_SELECTOR = '[class*="DefaultBarWrapper"] .cmd-icon-next, [class*="VinylPageBarWrapper"] .cmd-icon-next';

let playerKeydownHandler = null;

function isLaidOut(el) {
  if (!el) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return false;
  return getComputedStyle(el).visibility !== 'hidden';
}

// 全屏模式优先点全屏底栏，普通模式优先点底部播放栏；都没有就退回最后一个可见的。
function pickPlayerButton(selector) {
  const buttons = [];
  document.querySelectorAll(selector).forEach((el) => {
    const btn = el.closest('button') || el;
    if (buttons.indexOf(btn) === -1 && isLaidOut(btn)) buttons.push(btn);
  });
  if (!buttons.length) return null;
  const vinyl = document.documentElement.classList.contains('hush-vinyl-active');
  const preferred = vinyl
    ? buttons.find((btn) => btn.closest('[class*="VinylPageBarWrapper"]'))
    : buttons.find((btn) => btn.closest('[class*="DefaultBarWrapper"]'));
  return preferred || buttons[buttons.length - 1];
}

function triggerPlayerAction(action) {
  if (action === 'exitVinyl') return exitVinylFullscreen();
  let selector = NEXT_SELECTOR;
  if (action === 'playPause') selector = PLAY_PAUSE_SELECTOR;
  else if (action === 'prev') selector = PREV_SELECTOR;
  const btn = pickPlayerButton(selector);
  if (!btn) return false;
  btn.click();
  return true;
}

function isTypingTarget(el) {
  if (!el || el.nodeType !== 1) return false;
  if (el.isContentEditable) return true;
  return !!el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
}

function handlePlayerKeydown(e) {
  if (e.defaultPrevented || e.isComposing || e.repeat) return;
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const action = PLAYER_KEYS[e.key];
  if (!action) return;
  if (isTypingTarget(e.target) || isTypingTarget(document.activeElement)) return;
  if (!triggerPlayerAction(action)) return;
  e.preventDefault();
  e.stopPropagation();
}

function startKeyboard() {
  if (playerKeydownHandler) return;
  playerKeydownHandler = handlePlayerKeydown;
  // 捕获阶段：抢在站点自己的快捷键之前处理，避免同一个方向键被执行两次。
  window.addEventListener('keydown', playerKeydownHandler, true);
}

function stopKeyboard() {
  if (!playerKeydownHandler) return;
  window.removeEventListener('keydown', playerKeydownHandler, true);
  playerKeydownHandler = null;
}
