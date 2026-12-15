// Hush — 播放器层：全屏（纯享）状态判定、chrome 热区自动显隐、Esc / 方向键、封面点击与全屏退出箭头。

// 封面可见 = 全屏；与普通页共用 amlbg mesh，只维护 <html> 类 + 背景配色档位。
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
  document.documentElement.classList.toggle('hush-vinyl-active', active);
  if (active) ensureVinylNavEl();
  else hideChrome();
  // 按缓存指针重算热区类：切全屏不抖鼠标也要把显隐放对
  if (lastPointer) syncChrome(lastPointer);
  applyBackdropTuning();
}

// 进快退慢：进 = 封面露头就进（站点 1s 后才挂 body.vinyl-mode，不能等），vinyl-mode 挂上立刻跟进；
// 退 = 全屏层淡出、内容淡入，200ms 后撤 .hush-vinyl-active，380ms 后清 .hush-vinyl-leaving。
const VINYL_LEAVING_CLASS = 'hush-vinyl-leaving';
// 与 theme.js 对齐：180ms 全屏层淡出、260ms 内容淡入；200ms 撤 active（留一点富余），380ms 撤 leaving。
const VINYL_LEAVE_SWAP = 200;
const VINYL_LEAVE_TOTAL = 380;
let vinylOffTimer = 0;
let vinylLeaveTimer = 0;

function clearVinylLeaveTimers() {
  if (vinylOffTimer) {
    clearTimeout(vinylOffTimer);
    vinylOffTimer = 0;
  }
  if (vinylLeaveTimer) {
    clearTimeout(vinylLeaveTimer);
    vinylLeaveTimer = 0;
  }
}

function scheduleVinylActive(active) {
  const html = document.documentElement;
  if (active) {
    const wasLeaving = !!vinylOffTimer || html.classList.contains(VINYL_LEAVING_CLASS);
    if (vinylModeOffTimer) {
      clearTimeout(vinylModeOffTimer);
      vinylModeOffTimer = 0;
    }
    clearVinylLeaveTimers();
    html.classList.remove(VINYL_LEAVING_CLASS);
    applyVinylActive(true);
    // 淡出途中回全屏：applyVinylActive 早退，配色在这补一次。
    if (wasLeaving) applyBackdropTuning(true);
    return;
  }
  if (!vinylActive || vinylOffTimer) return;
  html.classList.add(VINYL_LEAVING_CLASS);
  applyBackdropTuning(false);
  vinylOffTimer = window.setTimeout(() => {
    vinylOffTimer = 0;
    applyVinylActive(false);
    vinylLeaveTimer = window.setTimeout(() => {
      vinylLeaveTimer = 0;
      html.classList.remove(VINYL_LEAVING_CLASS);
    }, VINYL_LEAVE_TOTAL - VINYL_LEAVE_SWAP);
  }, VINYL_LEAVE_SWAP);
}

// 站点点开全屏挂 body.vinyl-mode，关闭时摘掉；鼠标移到「播放器模式」按钮也会临时摘掉。
// 挂上立刻进；摘掉后轮询封面可见比例：真退场封面会滑出视口，hover 掉类则还在原处。
const VINYL_MODE_CHECK = 90;
const VINYL_MODE_POLL = 60;
const VINYL_MODE_TRIES = 6;
const VINYL_COVER_MOSTLY_VISIBLE = 0.95;
let vinylModeObserver = null;
let vinylModeOffTimer = 0;
let vinylModeTries = 0;

// 封面在视口里的可见面积占比（0..1）。只在状态变化时量一次，不进每帧路径。
function coverVisibleFraction() {
  let best = 0;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  coverEls().forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    const w = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0));
    const h = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
    best = Math.max(best, (w * h) / (r.width * r.height));
  });
  return best;
}

function ensureVinylModeWatcher() {
  if (vinylModeObserver || !document.body) return;
  vinylModeObserver = new MutationObserver(() => {
    if (document.body.classList.contains('vinyl-mode')) {
      if (vinylModeOffTimer) {
        clearTimeout(vinylModeOffTimer);
        vinylModeOffTimer = 0;
      }
      scheduleVinylActive(true);
      return;
    }
    if (!vinylActive || vinylOffTimer || vinylModeOffTimer) return;
    // 站点的退场滑动可能有一小段延迟：每 60ms 量一次，看到封面开始离开就收，
    // 最多试 6 次；期间 vinyl-mode 回来（只是 hover 摘类）就停。
    vinylModeTries = 0;
    const poll = () => {
      vinylModeOffTimer = 0;
      if (!vinylActive || vinylOffTimer) return;
      if (document.body.classList.contains('vinyl-mode')) return;
      if (coverVisibleFraction() < VINYL_COVER_MOSTLY_VISIBLE) {
        scheduleVinylActive(false);
        return;
      }
      if (++vinylModeTries >= VINYL_MODE_TRIES) return;
      vinylModeOffTimer = window.setTimeout(poll, VINYL_MODE_POLL);
    };
    vinylModeOffTimer = window.setTimeout(poll, VINYL_MODE_CHECK);
  });
  vinylModeObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
}

function stopVinylModeWatcher() {
  if (vinylModeObserver) {
    vinylModeObserver.disconnect();
    vinylModeObserver = null;
  }
  if (vinylModeOffTimer) {
    clearTimeout(vinylModeOffTimer);
    vinylModeOffTimer = 0;
  }
}

// 全屏播放器在普通页常驻但 0×0；用 IntersectionObserver 看可见性，不轮询 getBoundingClientRect。
// 音乐 / 播客封面都观察。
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
  if (!els.length) {
    // 容器整棵移除（路由切走）要退全屏，否则卡在 hush-vinyl-active：正文 hidden、底栏 none。
    if (vinylActive) scheduleVinylActive(false);
    return;
  }
  vinylObserver = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      const width = e.boundingClientRect.width;
      const ratio = width < 2 ? 0 : (e.isIntersecting ? e.intersectionRatio || 0.001 : 0);
      vinylVisibleMap.set(e.target, ratio);
    });
    let any = false;
    let mostly = false;
    vinylTargets.forEach((el) => {
      const r = vinylVisibleMap.get(el) || 0;
      if (r > 0) any = true;
      if (r >= 0.5) mostly = true;
    });
    // 进：露头就算（不能等站点 1s 后挂 vinyl-mode）；退：滑出一半就收，别等完全看不见（否则背景要空一阵才变暗）。
    if (!vinylActive || vinylOffTimer || document.documentElement.classList.contains(VINYL_LEAVING_CLASS)) {
      if (any) scheduleVinylActive(true);
      return;
    }
    if (!mostly) scheduleVinylActive(false);
  }, { threshold: [0, 0.5, 1] });
  els.forEach((el) => vinylObserver.observe(el));
}

function stopVinylObserver() {
  if (vinylObserver) {
    vinylObserver.disconnect();
    vinylObserver = null;
  }
  stopVinylModeWatcher();
  clearVinylLeaveTimers();
  vinylTargets = [];
  vinylActive = false;
  document.documentElement.classList.remove('hush-vinyl-active', VINYL_LEAVING_CLASS);
  applyBackdropTuning();
}

// 鼠标热区：全屏底部 / 普通底栏 / 侧边栏 / 顶栏的自动显隐；只切 <html> class，规则在 skinCss()。
//   .hush-vinyl-bar-show  全屏底部热区（视口底部 ~120px；当前仅同步类名）
//   .hush-bar-show        普通底栏（视口底部 ~96px）
//   .hush-sidebar-show    侧边栏抽屉（左边缘 12px 热区；已展开时在侧栏范围内保持）
const VINYL_BAR_CLASS = 'hush-vinyl-bar-show';
const VINYL_BAR_ZONE = 120; // px：视口底部多高算「靠近」（全屏底部热区）
const BAR_CLASS = 'hush-bar-show';
const BAR_ZONE = 96; // px：视口底部多高算「靠近」（普通底栏）
const SIDEBAR_CLASS = 'hush-sidebar-show';
const SIDEBAR_EDGE = 12; // px：左边缘唤出热区宽度
const SIDEBAR_HOLD = 210; // px：展开后鼠标在这个宽度内不收起（侧栏 202 + 阴影）
const HEADER_CLASS = 'hush-header-show';
// 一份清单驱动清除与切换，免得两处各写一遍漏项。
// 全屏热区类：顶部正中退出、左右边条切歌（三块 18vmin 区互斥）。
const VINYL_SIDE_LEFT = 'hush-vinyl-side-left';
const VINYL_SIDE_RIGHT = 'hush-vinyl-side-right';
const VINYL_SIDE_EXIT = 'hush-vinyl-side-exit';
// 热区按 vmin 算：顶部横带 8vmin、底部进度条让位 5vmin、左右边条 18vmin。
const ZONE_VMIN = 18;
const TOP_BAND_VMIN = 8;
const BOTTOM_GAP_VMIN = 5;
const CHROME_CLASSES = [
  VINYL_BAR_CLASS,
  BAR_CLASS,
  SIDEBAR_CLASS,
  HEADER_CLASS,
  VINYL_SIDE_LEFT,
  VINYL_SIDE_RIGHT,
  VINYL_SIDE_EXIT,
];
const HEADER_EDGE = 12; // px：顶部唤出热区高度
const HEADER_HOLD = 80; // px：展开后鼠标在这个高度内不收起（顶栏 72）
// 顶栏热区只覆盖居中的「返回键 + 搜索框」，不是整条顶边；展开后左右各放宽 160px。
const HEADER_SPAN_PAD = 24;
const HEADER_SPAN_PAD_OPEN = 160;
let headerSpanCache = null;
let hotZoneHandler = null;
let hotZoneRaf = 0;

// 路由切换会重挂 HeaderRow，缓存按元素身份失效：只认元素变了，别每 400ms 强制布局。
// 由 boot.js 的 400ms 同步调用；只按视口宽度失效会让顶栏热区永远停在旧坐标。
let headerRowEl = null;

function syncHeaderSpanTarget() {
  const el = document.querySelector('[class*="HeaderRow"]');
  if (el !== headerRowEl) {
    headerRowEl = el;
    headerSpanCache = null;
  }
}

// 全屏页没有 HeaderRow；侧栏展开 / 返回键挂载会让顶栏位移但元素不变。
// 量到缓存 2s，量不到缓存 500ms。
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

// 收起的抽屉 / 底栏不该留在 Tab 焦点链里。inert 不影响程序化 click、
// getBoundingClientRect 与 getComputedStyle，所以方向键、isLaidOut 都照常。
const CHROME_INERT = [
  [SIDEBAR_CLASS, 'body #contentContainer'],
  [HEADER_CLASS, 'body div:has(> [class*="HeaderRow"])'],
  [BAR_CLASS, 'footer [class*="DefaultBarWrapper"]'],
  [VINYL_BAR_CLASS, '[class*="VinylPageBarWrapper"]'],
];
let inertMask = -1;

function syncChromeInert(force) {
  const html = document.documentElement;
  let mask = 0;
  CHROME_INERT.forEach(([cls], i) => {
    if (!html.classList.contains(cls)) mask |= 1 << i;
  });
  if (mask === inertMask && !force) return;
  inertMask = mask;
  CHROME_INERT.forEach(([, sel], i) => {
    const off = (mask & (1 << i)) !== 0;
    document.querySelectorAll(sel).forEach((el) => {
      if (el.inert !== off) el.inert = off;
    });
  });
}

// 站点是 SPA，底栏 / 侧栏节点会整块重挂：由 boot.js 的 400ms 同步顺手补一遍
function refreshChromeInert() {
  if (hotZoneHandler) syncChromeInert(true);
}

// 收起全部热区；缓存的指针坐标由 onPointerLeave 清。
function hideChrome() {
  if (hotZoneRaf) {
    cancelAnimationFrame(hotZoneRaf);
    hotZoneRaf = 0;
  }
  headerSpanCache = null;
  document.documentElement.classList.remove(...CHROME_CLASSES);
  syncChromeInert();
}

// 鼠标离开窗口：清掉缓存坐标，别下次切状态时又按旧坐标把 chrome 叫回来
function onPointerLeave() {
  lastPointer = null;
  hideChrome();
  // 关掉插件后 CSS 已经不管显隐了：把 inert 全部摘掉
  CHROME_INERT.forEach(([, sel]) => {
    document.querySelectorAll(sel).forEach((el) => { el.inert = false; });
  });
  inertMask = -1;
}

// mousemove（rAF 节流）与进出全屏共用一套热区计算；指针位置必须缓存，
// 切全屏不抖鼠标也能把热区显隐放对。
let lastPointer = null;

function syncChrome(e) {
  if (!e) return;
  const html = document.documentElement;
  const vinyl = html.classList.contains('hush-vinyl-active');
  const nearBottom = e.clientY >= window.innerHeight - (vinyl ? VINYL_BAR_ZONE : BAR_ZONE);
  const dragging = e.buttons !== 0;
  // 拖动进度条时不要收起底栏（鼠标可能抬出热区）
  const show = {
    [VINYL_BAR_CLASS]: vinyl && (nearBottom || dragging),
    [BAR_CLASS]: !vinyl && (nearBottom || dragging),
  };
  // 侧边栏展开后，鼠标在侧栏范围内就不收
  const sidebarOpen = html.classList.contains(SIDEBAR_CLASS);
  show[SIDEBAR_CLASS] = !vinyl && e.clientX <= (sidebarOpen ? SIDEBAR_HOLD : SIDEBAR_EDGE);
  // 顶栏热区 = 「返回键 + 搜索框」那段（居中），不是整条顶边；展开后左右 / 高度放宽，打字时别收走
  const headerOpen = html.classList.contains(HEADER_CLASS);
  const span = headerSpan();
  const pad = headerOpen ? HEADER_SPAN_PAD_OPEN : HEADER_SPAN_PAD;
  const inSpan = e.clientX >= span.left - pad && e.clientX <= span.right + pad;
  const nearHeader = inSpan && e.clientY <= (headerOpen ? HEADER_HOLD : HEADER_EDGE);
  const typing = !!(document.activeElement && document.activeElement.closest &&
    document.activeElement.closest('[class*="HeaderRow"]'));
  // 侧边栏展开时顶栏让位（左上角同时够到两者时只出侧边栏，不然返回键/搜索框会压在栏目名上）
  const showHeader = show[SIDEBAR_CLASS] ? !!typing : (nearHeader || typing);
  show[HEADER_CLASS] = !vinyl && showHeader;
  // 全屏：顶部一整条横带 = 退出；左右边条只在「横带之下、进度条之上」响应（顶部 / 底部让位）。
  const W = window.innerWidth;
  const H = window.innerHeight;
  const vmin = Math.min(W, H) / 100;
  const topBand = Math.max(44, vmin * TOP_BAND_VMIN);
  const bottomGap = Math.max(28, vmin * BOTTOM_GAP_VMIN);
  const zone = vmin * ZONE_VMIN;
  show[VINYL_SIDE_EXIT] = vinyl && e.clientY <= topBand;
  const sideY = e.clientY > topBand && e.clientY < H - bottomGap;
  show[VINYL_SIDE_LEFT] = vinyl && !show[VINYL_SIDE_EXIT] && sideY && e.clientX <= zone;
  show[VINYL_SIDE_RIGHT] = vinyl && !show[VINYL_SIDE_EXIT] && sideY && e.clientX >= W - zone;
  CHROME_CLASSES.forEach((cls) => html.classList.toggle(cls, show[cls]));
  syncChromeInert();
}

function startHotZones() {
  if (hotZoneHandler) return;
  syncChromeInert();
  hotZoneHandler = (e) => {
    lastPointer = { clientX: e.clientX, clientY: e.clientY, buttons: e.buttons };
    if (hotZoneRaf) return;
    hotZoneRaf = requestAnimationFrame(() => {
      hotZoneRaf = 0;
      syncChrome(lastPointer);
    });
  };
  document.addEventListener('mousemove', hotZoneHandler, { passive: true });
  document.documentElement.addEventListener('mouseleave', onPointerLeave);
}

function stopHotZones() {
  if (hotZoneHandler) {
    document.removeEventListener('mousemove', hotZoneHandler);
    document.documentElement.removeEventListener('mouseleave', onPointerLeave);
    hotZoneHandler = null;
  }
  lastPointer = null;
  hideChrome();
  // 关掉插件后 CSS 已经不管显隐了：把 inert 全部摘掉
  CHROME_INERT.forEach(([, sel]) => {
    document.querySelectorAll(sel).forEach((el) => { el.inert = false; });
  });
  inertMask = -1;
}

// Esc 退出全屏：站点不处理 Esc，点隐藏的退出按钮（display:none 仍在 DOM，click 有效）；找不到就点底栏小封面。
const EXIT_BUTTON_SELECTOR = '.page-header .close button, [title="退出全屏纯享"]';
const MINI_COVER_SELECTOR = '[class*="vinylImgCls"]';

function exitVinylFullscreen() {
  if (!vinylIsActive()) return false;
  // 退场淡出期间不要再点一次：小封面是反转入口，会把刚退的全屏切回来
  if (vinylOffTimer) return false;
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

// 键盘：↓ 播放 / 暂停，← 上一首，→ 下一首，全屏 Esc 退出。
// 播放键两套底栏共用同一个 id；全屏时普通底栏被 CSS 隐藏，按 rect 选真正在页面上的那套；输入框 / 可编辑区不劫持方向键。
const PLAYER_KEYS = {
  ArrowUp: 'toggleVinyl',
  ArrowDown: 'playPause',
  ArrowLeft: 'prev',
  ArrowRight: 'next',
  Escape: 'exitVinyl',
};
// 上一首 / 下一首：站点把图标渲染成裸 SVG，旧的 cmd-icon-pre/next 类已不存在；
// title 前缀是当前唯一稳定的标识。两套底栏都限定在 BAR_SCOPE 内。
const BAR_SCOPE = ':is([class*="DefaultBarWrapper"], [class*="VinylPageBarWrapper"])';
const PREV_SELECTOR = `${BAR_SCOPE} [title^="上一首"], ${BAR_SCOPE} .cmd-icon-pre`;
const NEXT_SELECTOR = `${BAR_SCOPE} [title^="下一首"], ${BAR_SCOPE} .cmd-icon-next`;
// 弹窗 / 侧板开着时按键先给站点（Esc 关弹窗，方向键不被背景播放器抢走）。
const MODAL_SELECTOR = '[role="dialog"], .cmd-modal, [class*="ModalWrapper"], .cmd-sidesheet';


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
  const vinyl = vinylIsActive();
  const preferred = vinyl
    ? buttons.find((btn) => btn.closest('[class*="VinylPageBarWrapper"]'))
    : buttons.find((btn) => btn.closest('[class*="DefaultBarWrapper"]'));
  return preferred || buttons[buttons.length - 1];
}

// 全屏开关：进全屏点底栏小封面（站点自己的入口），已经在全屏就退出（Esc 同一条路）。
function toggleVinylFullscreen() {
  if (!vinylIsActive()) {
    const cover = document.querySelector(MINI_COVER_SELECTOR);
    if (!cover) return false;
    cover.click();
    return true;
  }
  return exitVinylFullscreen();
}

function triggerPlayerAction(action) {
  if (action === 'exitVinyl') return exitVinylFullscreen();
  if (action === 'toggleVinyl') return toggleVinylFullscreen();
  const selector =
    action === 'playPause' ? PLAY_PAUSE_SELECTOR : action === 'prev' ? PREV_SELECTOR : NEXT_SELECTOR;
  const btn = pickPlayerButton(selector);
  if (!btn) return false;
  btn.click();
  return true;
}

function isTypingTarget(el, allowRange) {
  if (!el || el.nodeType !== 1) return false;
  if (el.isContentEditable) return true;
  const t = el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
  return !!t && !(allowRange && t.matches('input[type="range"]'));
}

function handlePlayerKeydown(e) {
  if (e.defaultPrevented || e.isComposing || e.repeat) return;
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const action = PLAYER_KEYS[e.key];
  if (!action) return;
  const forExit = action === 'exitVinyl';
  // 拖完进度条 / 音量条后焦点还在 range 上：Esc 仍要能退出全屏
  if (isTypingTarget(e.target, forExit) || isTypingTarget(document.activeElement, forExit)) return;
  // 弹窗 / 侧板开着：键盘归站点
  if (visibleModal()) return;
  if (!triggerPlayerAction(action)) return;
  e.preventDefault();
  e.stopPropagation();
}

function visibleModal() {
  // 弹窗容器可能只是带布局的隐藏占位（opacity:0 / display:none），不能只看尺寸
  return Array.prototype.some.call(document.querySelectorAll(MODAL_SELECTOR), (el) => {
    if (!isLaidOut(el)) return false;
    const cs = getComputedStyle(el);
    return cs.opacity !== '0' && cs.display !== 'none';
  });
}

function startKeyboard() {
  if (playerKeydownHandler) return;
  playerKeydownHandler = handlePlayerKeydown;
  // 捕获阶段：抢在站点快捷键之前，避免方向键执行两次。
  window.addEventListener('keydown', playerKeydownHandler, true);
}

function stopKeyboard() {
  if (!playerKeydownHandler) return;
  window.removeEventListener('keydown', playerKeydownHandler, true);
  playerKeydownHandler = null;
}

// 全屏交互：点封面 = 播放 / 暂停；顶部退出箭头与左右点击层走和键盘同一条 triggerPlayerAction。
// 站点不给封面绑 click；只点站点自己的控制键，外观在 skinCss()。
const VINYL_NAV_ID = 'hush-vinyl-nav';
// 覆盖层 / 侧板 / 菜单开着时，点封面不算播放控制（先把菜单关掉再说）
const VINYL_CLICK_BLOCKERS = MODAL_SELECTOR + ', [class*="StyledMenu"]';

let vinylNavEl = null;
let vinylCoverClick = null;

function vinylIsActive() {
  return document.documentElement.classList.contains('hush-vinyl-active');
}

function buildVinylNav() {
  const wrap = document.createElement('div');
  wrap.id = VINYL_NAV_ID;
  // 三块整侧点击层：左/右从屏幕边缘到封面边缘（底留 22px 给进度条），顶部正中小方块退出
  const hit = (kind, action) => {
    const h = document.createElement('div');
    h.className = 'hush-vinyl-hit hush-vinyl-hit-' + kind;
    h.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      triggerPlayerAction(action);
    });
    return h;
  };
  wrap.appendChild(hit('prev', 'prev'));
  wrap.appendChild(hit('next', 'next'));
  wrap.appendChild(hit('exit', 'exitVinyl'));
  return wrap;
}

function onVinylCoverClick(e) {
  if (!vinylIsActive()) return;
  const el = e.target && e.target.nodeType === 1 ? e.target : null;
  if (!el || !el.closest(COVER_SELECTOR)) return;
  if (el.closest('button, a, input, [role="button"]')) return;
  if (el.closest(VINYL_CLICK_BLOCKERS)) return;
  if (!triggerPlayerAction('playPause')) return;
  e.preventDefault();
  e.stopPropagation();
}

// document_start 时 body 可能还没解析出来：监听器先挂（document 一直在），节点等 body 有了再建，
// 由 applyVinylActive / boot.js 的同步补上——不能因为 body 为 null 就整个 return 掉。
function ensureVinylNavEl() {
  if (vinylNavEl || !document.body) return;
  vinylNavEl = buildVinylNav();
  document.body.appendChild(vinylNavEl);
}

function startVinylNav() {
  if (!vinylCoverClick) {
    vinylCoverClick = onVinylCoverClick;
    document.addEventListener('click', vinylCoverClick, false);
  }
  ensureVinylNavEl();
}

function stopVinylNav() {
  if (vinylCoverClick) {
    document.removeEventListener('click', vinylCoverClick, false);
    vinylCoverClick = null;
  }
  if (vinylNavEl) {
    vinylNavEl.remove();
    vinylNavEl = null;
  }
}
