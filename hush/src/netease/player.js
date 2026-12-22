// Hush — 播放器层：全屏（纯享）状态判定、chrome 热区自动显隐、Esc / 方向键、封面手势（点击 / 拖拽切歌与退出）。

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
  if (active) {
    // 上一次向下拖拽退场的位移变量还没清时又进了全屏：立刻归零，别让新封面歪着出来
    if (typeof resetVinylDragVisuals === 'function') resetVinylDragVisuals();
  } else {
    hideChrome();
    if (typeof cancelVinylPointer === 'function' && vinylPointer) cancelVinylPointer();
    if (vinylDealTimer) {
      clearTimeout(vinylDealTimer);
      vinylDealTimer = 0;
    }
    if (vinylDealRaf) {
      cancelAnimationFrame(vinylDealRaf);
      vinylDealRaf = 0;
    }
    document.documentElement.classList.remove('hush-vinyl-deal-next', 'hush-vinyl-deal-prev');
  }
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
    if (wasLeaving && typeof resetVinylDragVisuals === 'function') resetVinylDragVisuals();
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
    // 退场淡出期间忽略可见性变化（封面还在淡出但还 visible，别把 leaving 反切回全屏）
    if (vinylOffTimer || document.documentElement.classList.contains(VINYL_LEAVING_CLASS)) return;
    // 不进全屏态时：露头就进（不能等站点 1s 后挂 vinyl-mode）
    if (!vinylActive) {
      if (any) scheduleVinylActive(true);
      return;
    }
    // 退：滑出一半就收，别等完全看不见（否则背景要空一阵才变暗）。
    // 正在拖拽封面时绝不能因为卡片被拖低、可见比例下降而触发退场（会打断拖拽并卡死状态）。
    if (!mostly) {
      if (vinylPointer) return;
      scheduleVinylActive(false);
    }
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
// 全屏不再用屏幕边缘热区：交互全部在封面上（点击 / 左右拖切歌 / 向下拖退出）。
const CHROME_CLASSES = [
  VINYL_BAR_CLASS,
  BAR_CLASS,
  SIDEBAR_CLASS,
  HEADER_CLASS,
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

// 全屏页仍有 HeaderRow（默认被 should-hide-under-vinyl-mode 藏起）；侧栏展开 / 返回键挂载会让顶栏位移但元素不变。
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
  const ae = document.activeElement;
  const typing = !!(ae && ae.closest && ae.closest('[class*="HeaderRow"]'));
  hideChrome();
  // 搜索框聚焦 / 正在输入时鼠标移出窗口：只保留顶栏，其余 chrome 照常收起
  if (typing) {
    document.documentElement.classList.add(HEADER_CLASS);
    syncChromeInert();
  }
}

// mousemove（rAF 节流）与进出全屏共用一套热区计算；指针位置必须缓存，
// 切全屏不抖鼠标也能把热区显隐放对。
let lastPointer = null;
let lastSidebarOpen = false;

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
  if (sidebarOpen !== lastSidebarOpen) {
    lastSidebarOpen = sidebarOpen;
    headerSpanCache = null;
  }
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
  // 全屏也允许顶栏搜索框从顶部滑出（不再有全屏热区，顶部边缘是空的）
  show[HEADER_CLASS] = showHeader;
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
  ' ': 'playPause',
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
  // Space 激活聚焦中的按钮 / 链接时让给站点（保持原生键盘激活）
  if (e.key === ' ' && e.target && e.target.closest && e.target.closest('button, a, [role="button"]')) return;
  // 弹窗 / 侧板 / 菜单开着：键盘归站点
  if (visibleModal() || vinylMenuOpen()) return;
  if (!triggerPlayerAction(action)) return;
  if (vinylIsActive() && (action === 'prev' || action === 'next')) dealVinylCard(action);
  e.preventDefault();
  e.stopPropagation();
}

function visibleModal() {
  // 弹窗容器可能只是带布局的隐藏占位（opacity:0 / display:none / 屏幕外），不能只看尺寸
  return Array.prototype.some.call(document.querySelectorAll(MODAL_SELECTOR), (el) => {
    if (!isLaidOut(el)) return false;
    const cs = getComputedStyle(el);
    if (cs.opacity === '0' || cs.display === 'none' || cs.pointerEvents === 'none') return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    if (r.right <= 0 || r.bottom <= 0 || r.left >= window.innerWidth || r.top >= window.innerHeight) return false;
    return true;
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

// 全屏手势：没有可见按钮，也没有屏幕边缘热区。
// 轻点封面 = 播放 / 暂停；向左拖 = 下一首，向右拖 = 上一首；向下拖 = 退出全屏。
// 只有拖拽期间封面才倾斜 / 位移 / 加强光晕，静止时保持端正；外观在 skinCss()。
// 覆盖层 / 侧板 / 菜单开着时，手势不算播放控制（先把菜单关掉再说）
const VINYL_CLICK_BLOCKERS = MODAL_SELECTOR + ', [class*="StyledMenu"]';
const VINYL_DEADZONE = 8;
const VINYL_FLICK_VX = 0.55; // px/ms
const VINYL_FLICK_VY = 0.60; // px/ms
const VINYL_MIN_FLICK_DIST = 28;
const VINYL_EXIT_VAR_HOLD = 420; // 退场期间保留拖拽后的位置，等 leaving 淡出完再清变量

let vinylPointer = null;
let vinylExitCleanupTimer = 0;
let vinylDealTimer = 0;
let vinylDealRaf = 0;
let vinylDragEl = null;
let vinylPointerListenersBound = false;
let vinylPointerDownHandler = null;
let vinylPointerMoveHandler = null;
let vinylPointerUpHandler = null;
let vinylPointerCancelHandler = null;
let vinylCoverClick = null;
let vinylDragStartSuppress = null;
let vinylBlurHandler = null;

function vinylIsActive() {
  return document.documentElement.classList.contains('hush-vinyl-active');
}

function vinylMenuOpen() {
  return Array.prototype.some.call(document.querySelectorAll('[class*="StyledMenu"]'), (el) => {
    if (!isLaidOut(el)) return false;
    const cs = getComputedStyle(el);
    if (cs.opacity === '0' || cs.display === 'none' || cs.pointerEvents === 'none') return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    if (r.right <= 0 || r.bottom <= 0 || r.left >= window.innerWidth || r.top >= window.innerHeight) return false;
    return true;
  });
}

function vinylBlocked(target) {
  if (visibleModal() || vinylMenuOpen()) return true;
  const el = target && target.nodeType === 1 ? target : null;
  return !!(el && el.closest && el.closest(VINYL_CLICK_BLOCKERS));
}

function vinylDragCover(target) {
  const el = target && target.nodeType === 1 ? target : null;
  if (!el) return null;
  if (el.closest('button, a, input, [role="button"]')) return null;
  const voice = el.closest('[class*="VoiceCoverContainer"] .cover');
  if (voice) return voice;
  return el.closest('[class*="VinylCoverContainer"]');
}

function vinylDragThresholdX() {
  return Math.max(48, Math.min(140, window.innerWidth * 0.14));
}

function vinylDragThresholdY() {
  // 垂直阈值必须随视口缩小：小窗口里固定 110px 的下限会让向下退出几乎不可能触发。
  return Math.max(16, Math.min(170, window.innerHeight * 0.13));
}

function setVinylDragVars(el, dx, dy, rot) {
  const t = el && el.style ? el.style : document.documentElement.style;
  vinylDragEl = el || null;
  t.setProperty('--hush-vinyl-dx', dx.toFixed(2) + 'px');
  t.setProperty('--hush-vinyl-dy', dy.toFixed(2) + 'px');
  t.setProperty('--hush-vinyl-rot', rot.toFixed(2) + 'deg');
}

function clearVinylDragVarsFor(el) {
  const targets = [];
  if (el && el.style) targets.push(el.style);
  const rootStyle = document.documentElement.style;
  if (targets.indexOf(rootStyle) === -1) targets.push(rootStyle);
  targets.forEach((st) => {
    st.removeProperty('--hush-vinyl-dx');
    st.removeProperty('--hush-vinyl-dy');
    st.removeProperty('--hush-vinyl-rot');
  });
  document.documentElement.classList.remove('hush-vinyl-dragging', 'hush-vinyl-armed');
  if (!el || vinylDragEl === el) vinylDragEl = null;
}

function clearVinylDragVars() {
  clearVinylDragVarsFor(vinylDragEl);
}

function resetVinylDragVisuals() {
  if (vinylExitCleanupTimer) {
    clearTimeout(vinylExitCleanupTimer);
    vinylExitCleanupTimer = 0;
  }
  clearVinylDragVars();
}

function holdVinylDragForExit(el) {
  document.documentElement.classList.remove('hush-vinyl-dragging', 'hush-vinyl-armed');
  if (vinylExitCleanupTimer) clearTimeout(vinylExitCleanupTimer);
  vinylExitCleanupTimer = window.setTimeout(() => {
    vinylExitCleanupTimer = 0;
    clearVinylDragVarsFor(el);
  }, VINYL_EXIT_VAR_HOLD);
}

function dealVinylCard(action) {
  const html = document.documentElement;
  const cls = action === 'next' ? 'hush-vinyl-deal-next' : action === 'prev' ? 'hush-vinyl-deal-prev' : '';
  if (!cls) return;
  if (vinylDealTimer) {
    clearTimeout(vinylDealTimer);
    vinylDealTimer = 0;
  }
  if (vinylDealRaf) cancelAnimationFrame(vinylDealRaf);
  html.classList.remove('hush-vinyl-deal-next', 'hush-vinyl-deal-prev');
  vinylDealRaf = requestAnimationFrame(() => {
    vinylDealRaf = 0;
    if (!vinylIsActive() || html.classList.contains(VINYL_LEAVING_CLASS) || vinylOffTimer) return;
    html.classList.add(cls);
    vinylDealTimer = window.setTimeout(() => {
      vinylDealTimer = 0;
      html.classList.remove('hush-vinyl-deal-next', 'hush-vinyl-deal-prev');
    }, 380);
  });
}

function bindVinylPointerListeners() {
  if (vinylPointerListenersBound) return;
  vinylPointerListenersBound = true;
  window.addEventListener('pointermove', vinylPointerMoveHandler, { passive: false });
  window.addEventListener('pointerup', vinylPointerUpHandler, false);
  window.addEventListener('pointercancel', vinylPointerCancelHandler, false);
}

function unbindVinylPointerListeners() {
  if (!vinylPointerListenersBound) return;
  vinylPointerListenersBound = false;
  window.removeEventListener('pointermove', vinylPointerMoveHandler);
  window.removeEventListener('pointerup', vinylPointerUpHandler, false);
  window.removeEventListener('pointercancel', vinylPointerCancelHandler, false);
}

function releaseVinylPointer(st) {
  if (vinylPointer === st) vinylPointer = null;
  if (st && st.lostHandler && st.el) {
    try {
      st.el.removeEventListener('lostpointercapture', st.lostHandler);
    } catch (err) {
      /* ignore */
    }
    st.lostHandler = null;
  }
  if (st && st.raf) {
    cancelAnimationFrame(st.raf);
    st.raf = 0;
  }
  if (st && st.el && st.pointerId != null) {
    try {
      st.el.releasePointerCapture(st.pointerId);
    } catch (err) {
      /* ignore */
    }
  }
  if (!vinylPointer) unbindVinylPointerListeners();
}

function cancelVinylPointer() {
  const st = vinylPointer;
  if (st) releaseVinylPointer(st);
  resetVinylDragVisuals();
}

function onVinylLostPointerCapture(e) {
  const st = vinylPointer;
  if (!st || e.pointerId !== st.pointerId) return;
  cancelVinylPointer();
}

function onVinylPointerDown(e) {
  if (e.button !== 0 || e.isPrimary === false) return;
  if (!vinylIsActive()) return;
  const html = document.documentElement;
  if (html.classList.contains(VINYL_LEAVING_CLASS) || vinylOffTimer) return;
  if (vinylBlocked(e.target)) return;
  const cover = vinylDragCover(e.target);
  if (!cover) return;
  const ae = document.activeElement;
  if (ae && ae.closest && ae.closest('[class*="HeaderRow"]')) {
    try {
      ae.blur();
    } catch (err) {
      /* ignore */
    }
    if (lastPointer) syncChrome(lastPointer);
  }
  if (vinylPointer) cancelVinylPointer();
  resetVinylDragVisuals();
  if (vinylDealTimer) {
    clearTimeout(vinylDealTimer);
    vinylDealTimer = 0;
  }
  if (vinylDealRaf) {
    cancelAnimationFrame(vinylDealRaf);
    vinylDealRaf = 0;
  }
  html.classList.remove('hush-vinyl-deal-next', 'hush-vinyl-deal-prev');
  const pointerId = e.pointerId;
  const lostHandler = (ev) => {
    if (ev.pointerId !== pointerId) return;
    if (vinylPointer && vinylPointer.pointerId === pointerId) cancelVinylPointer();
  };
  cover.addEventListener('lostpointercapture', lostHandler, { once: true });
  try {
    cover.setPointerCapture(e.pointerId);
  } catch (err) {
    /* ignore */
  }
  vinylPointer = {
    lostHandler,
    pointerId: e.pointerId,
    el: cover,
    startX: e.clientX,
    startY: e.clientY,
    lastX: e.clientX,
    lastY: e.clientY,
    lastT: e.timeStamp,
    vx: 0,
    vy: 0,
    axis: null,
    dragging: false,
    armed: false,
    action: '',
    raf: 0,
    pendingX: e.clientX,
    pendingY: e.clientY,
    pendingT: e.timeStamp,
  };
  bindVinylPointerListeners();
  e.preventDefault();
}

function beginVinylDrag(st, dx, dy) {
  if (st.dragging) return true;
  if (dx * dx + dy * dy < VINYL_DEADZONE * VINYL_DEADZONE) return false;
  st.dragging = true;
  document.documentElement.classList.add('hush-vinyl-dragging');
  return true;
}

function applyVinylDragState(st, dx, dy) {
  const html = document.documentElement;
  // 还没进入 armed 前轴不写死：先往右 9px 再往下 150px 仍然应该能进入退出手势
  if (!st.armed) {
    if (Math.abs(dx) > Math.abs(dy) * 1.15) st.axis = 'x';
    else if (Math.abs(dy) > Math.abs(dx) * 1.15) st.axis = 'y';
    else st.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
  }
  let armed = false;
  if (st.axis === 'x') {
    const th = vinylDragThresholdX();
    const adx = Math.abs(dx);
    const eff = adx > th ? Math.sign(dx) * (th + (adx - th) * 0.35) : dx;
    const rot = clampNum(eff * 0.045, -9, 9);
    setVinylDragVars(st.el, eff, dy * 0.12, rot);
    const cold = adx >= th || (Math.abs(st.vx) > VINYL_FLICK_VX && adx > VINYL_MIN_FLICK_DIST);
    armed = st.armed ? adx >= th * 0.82 || cold : cold;
    st.action = dx < 0 ? 'next' : 'prev';
  } else {
    const th = vinylDragThresholdY();
    const up = dy < 0;
    const eff = up ? dy * 0.25 : dy > th ? th + (dy - th) * 0.35 : dy;
    const rot = up ? 0 : clampNum(dy * 0.015, 0, 4);
    setVinylDragVars(st.el, dx * 0.1, eff, rot);
    const cold = !up && (dy >= th || (st.vy > VINYL_FLICK_VY && dy > VINYL_MIN_FLICK_DIST));
    armed = st.armed ? dy > 0 && dy >= th * 0.82 : cold;
    st.action = 'exitVinyl';
  }
  st.armed = armed;
  if (html.classList.contains('hush-vinyl-armed') !== armed) {
    html.classList.toggle('hush-vinyl-armed', armed);
  }
}

function processVinylPointerMove(st, x, y, ts) {
  const dx = x - st.startX;
  const dy = y - st.startY;
  const dt = Math.max(1, ts - st.lastT);
  st.vx = st.vx * 0.65 + ((x - st.lastX) / dt) * 0.35;
  st.vy = st.vy * 0.65 + ((y - st.lastY) / dt) * 0.35;
  st.lastX = x;
  st.lastY = y;
  st.lastT = ts;
  if (!beginVinylDrag(st, dx, dy)) return;
  applyVinylDragState(st, dx, dy);
}

function onVinylPointerMove(e) {
  const st = vinylPointer;
  if (!st || e.pointerId !== st.pointerId) return;
  const html = document.documentElement;
  if (!vinylIsActive() || html.classList.contains(VINYL_LEAVING_CLASS) || vinylOffTimer) {
    cancelVinylPointer();
    return;
  }
  st.pendingX = e.clientX;
  st.pendingY = e.clientY;
  st.pendingT = e.timeStamp;
  e.preventDefault();
  if (st.raf) return;
  st.raf = requestAnimationFrame(() => {
    st.raf = 0;
    if (vinylPointer !== st) return;
    processVinylPointerMove(st, st.pendingX, st.pendingY, st.pendingT);
  });
}

function onVinylPointerUp(e) {
  const st = vinylPointer;
  if (!st || e.pointerId !== st.pointerId) return;
  const html = document.documentElement;
  if (!vinylIsActive() || html.classList.contains(VINYL_LEAVING_CLASS) || vinylOffTimer) {
    releaseVinylPointer(st);
    resetVinylDragVisuals();
    return;
  }
  const hadPending = !!st.raf;
  if (st.raf) {
    cancelAnimationFrame(st.raf);
    st.raf = 0;
  }
  const dx = e.clientX - st.startX;
  const dy = e.clientY - st.startY;
  const movedAtUp = e.clientX !== st.lastX || e.clientY !== st.lastY;
  if (e.timeStamp - st.pendingT > 90) {
    // 停住 >90ms 再松手不算轻甩：只更新最终位置，不让速度被重新算出来
    st.vx = 0;
    st.vy = 0;
    st.lastX = e.clientX;
    st.lastY = e.clientY;
    st.lastT = e.timeStamp;
    if (beginVinylDrag(st, dx, dy)) applyVinylDragState(st, dx, dy);
  } else if (hadPending || movedAtUp) {
    // 快速轻甩时 pointerup 可能早于排队中的 rAF：把最终采样也送进同一条速度 / 状态计算
    processVinylPointerMove(st, e.clientX, e.clientY, e.timeStamp);
  } else if (beginVinylDrag(st, dx, dy)) {
    // 没有新位移（最后一帧 rAF 已处理）：保留已有速度，只刷新状态
    applyVinylDragState(st, dx, dy);
  }
  const wasDragging = st.dragging;
  const action = st.action;
  let armed = st.armed;
  if (wasDragging) {
    const flickX = Math.abs(st.vx) > VINYL_FLICK_VX && Math.abs(dx) > VINYL_MIN_FLICK_DIST;
    const flickY = st.vy > VINYL_FLICK_VY && dy > VINYL_MIN_FLICK_DIST;
    if (st.axis === 'x' && Math.abs(dx) < vinylDragThresholdX() * 0.82 && !flickX) armed = false;
    if (st.axis === 'y' && (dy <= 0 || dy < vinylDragThresholdY() * 0.82) && !flickY) armed = false;
  }
  const blocked = vinylBlocked(e.target);
  releaseVinylPointer(st);
  if (wasDragging) {
    e.preventDefault();
    e.stopPropagation();
  }
  if (blocked) {
    resetVinylDragVisuals();
    return;
  }
  if (!wasDragging) {
    if (dx * dx + dy * dy < VINYL_DEADZONE * VINYL_DEADZONE) {
      if (triggerPlayerAction('playPause')) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
    resetVinylDragVisuals();
    return;
  }
  if (!armed) {
    resetVinylDragVisuals();
    return;
  }
  if (action === 'exitVinyl') {
    if (triggerPlayerAction('exitVinyl')) {
      // 保留当前位移 / 倾斜让它在原地淡出；拖拽类立刻撤掉
      holdVinylDragForExit(st.el);
    } else {
      resetVinylDragVisuals();
    }
    return;
  }
  if (action === 'prev' || action === 'next') {
    if (triggerPlayerAction(action)) {
      resetVinylDragVisuals();
      dealVinylCard(action);
    } else {
      resetVinylDragVisuals();
    }
    return;
  }
  resetVinylDragVisuals();
}

function onVinylPointerCancel(e) {
  const st = vinylPointer;
  if (!st || e.pointerId !== st.pointerId) return;
  cancelVinylPointer();
}

// 站点不给封面绑 click；这里只负责吞掉原生 / 站点 click，真正的点击在 pointerup 处理，避免手势之后重复触发。
function onVinylCoverClick(e) {
  if (!vinylIsActive()) return;
  const el = e.target && e.target.nodeType === 1 ? e.target : null;
  if (!el || !el.closest(COVER_SELECTOR)) return;
  if (el.closest('button, a, input, [role="button"]')) return;
  if (vinylBlocked(el)) return;
  e.preventDefault();
  e.stopPropagation();
}

function onVinylDragStart(e) {
  if (!vinylIsActive()) return;
  const el = e.target && e.target.nodeType === 1 ? e.target : null;
  if (el && el.closest(COVER_SELECTOR)) e.preventDefault();
}

function onVinylWindowBlur() {
  if (vinylPointer) cancelVinylPointer();
}

function startVinylGestures() {
  if (vinylPointerDownHandler) return;
  vinylPointerDownHandler = onVinylPointerDown;
  vinylPointerMoveHandler = onVinylPointerMove;
  vinylPointerUpHandler = onVinylPointerUp;
  vinylPointerCancelHandler = onVinylPointerCancel;
  vinylCoverClick = onVinylCoverClick;
  vinylDragStartSuppress = onVinylDragStart;
  vinylBlurHandler = onVinylWindowBlur;
  document.addEventListener('pointerdown', vinylPointerDownHandler, true);
  document.addEventListener('click', vinylCoverClick, true);
  document.addEventListener('dragstart', vinylDragStartSuppress, true);
  window.addEventListener('blur', vinylBlurHandler);
}

function stopVinylGestures() {
  if (vinylPointerDownHandler) {
    document.removeEventListener('pointerdown', vinylPointerDownHandler, true);
    unbindVinylPointerListeners();
    vinylPointerDownHandler = null;
    vinylPointerMoveHandler = null;
    vinylPointerUpHandler = null;
    vinylPointerCancelHandler = null;
  }
  if (vinylCoverClick) {
    document.removeEventListener('click', vinylCoverClick, true);
    vinylCoverClick = null;
  }
  if (vinylDragStartSuppress) {
    document.removeEventListener('dragstart', vinylDragStartSuppress, true);
    vinylDragStartSuppress = null;
  }
  if (vinylBlurHandler) {
    window.removeEventListener('blur', vinylBlurHandler);
    vinylBlurHandler = null;
  }
  if (vinylDealTimer) {
    clearTimeout(vinylDealTimer);
    vinylDealTimer = 0;
  }
  if (vinylDealRaf) {
    cancelAnimationFrame(vinylDealRaf);
    vinylDealRaf = 0;
  }
  cancelVinylPointer();
  document.documentElement.classList.remove('hush-vinyl-deal-next', 'hush-vinyl-deal-prev');
}
