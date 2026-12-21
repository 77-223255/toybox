// Hush — 背景层（vendor/amlbg.js 不要手改，这里只接线）
// 对外：startBackdrop / stopBackdrop / updateBackdropCover / kickBackdrop / applyBackdropTuning。
// 整页背景：amlbg 把当前封面喂给动画 mesh；封面用 512 缩略图，必须自己 new Image() + crossOrigin
// （amlbg 要读像素，页面 img 跨域无 CORS 会污染 canvas）；采样色写 --hush-track-color / --hush-track-rgb。
const BACKDROP_ID = 'hush-backdrop';

// 可调档位：只改这几个常量，别散落到后面。
const BACKDROP_FPS = 60;
const BACKDROP_RENDER_SCALE = 0.85;
// speed 是 amlbg 的 time 增量倍率。
const BACKDROP_SPEED = 1.35;
// motion 必须是 'exciting'，否则 pinchMix 恒为 0、pinch 关闭。
const BACKDROP_MOTION = 'exciting';

// 取封面的优先级：底栏小缩略图 → 全屏封面 → 播客封面
const BACKDROP_COVER_SELECTOR =
  '[class*="DefaultBarWrapper"] [class*="vinylImgCls"] img, ' +
  '[class*="VinylCoverContainer"] [class*="CenterImg"][class*="Cover"] img, ' +
  '[class*="VoiceCoverContainer"] .cover img';
const BACKDROP_COVER_SIZE = 512;

// 多处 amlbg 调用只需吞异常，收在一处。
function backdropQuiet(fn) {
  try {
    fn();
  } catch {
    /* ignore */
  }
}

let backdrop = null;
let backdropCoverUrl = '';
let backdropLum = 0.5; // 封面平均亮度（0..1）
let backdropChroma = 0.4; // 封面平均彩度（0..1）：越"吵"的封面压得越多
let coverObserver = null;
let coverTargets = [];
let coverTimer = 0;
let backdropKickTimer = 0;
let backdropKickTries = 0;
let backdropRun = 0;
// 冻结期间换的那张封面：恢复播放时交给 amlbg。
let pendingCoverImg = null;
// amlbg 是否已拿到封面（冻结时首张仍要画）。
let backdropHasCover = false;

function ensureBackdropHost() {
  let host = document.getElementById(BACKDROP_ID);
  if (host) return host;
  host = document.createElement('div');
  host.id = BACKDROP_ID;
  host.setAttribute('aria-hidden', 'true');
  host.appendChild(document.createElement('canvas'));
  (document.body || document.documentElement).appendChild(host);
  return host;
}

// 优先读观察器算好的 coverTargets，避免再次全文档扫描。
function backdropCoverSrc(targets) {
  const imgs = targets && targets.length
    ? targets
    : document.querySelectorAll(BACKDROP_COVER_SELECTOR);
  for (let i = 0; i < imgs.length; i++) {
    const src = imgs[i].currentSrc || imgs[i].src;
    if (src && src.indexOf('data:') !== 0 && src.indexOf('trackBlank') === -1) return src;
  }
  return '';
}

// 复用采样画布；两次采样共用，各自设尺寸。
let sampleCanvas = null;
function sampleCtx(n) {
  if (!sampleCanvas) sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = n;
  sampleCanvas.height = n;
  return sampleCanvas.getContext('2d', { willReadFrequently: true });
}

// 封面统计：lum 平均亮度 / chroma 平均彩度；读不到像素就给中值。
function artworkStats(img) {
  const fallback = { lum: 0.5, chroma: 0.4 };
  try {
    const n = 16;
    const ctx = sampleCtx(n);
    ctx.drawImage(img, 0, 0, n, n);
    const data = ctx.getImageData(0, 0, n, n).data;
    let lumSum = 0;
    let chromaSum = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      lumSum += (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      const max = Math.max(r, g, b);
      chromaSum += max ? (max - Math.min(r, g, b)) / max : 0;
      count++;
    }
    return count ? { lum: lumSum / count, chroma: chromaSum / count } : fallback;
  } catch {
    return fallback;
  }
}

// 进度条：站点全屏滑块内联 --track-color、普通底栏用固定色；skinCss() 用 --hush-track-color 统一盖掉 .track。
// 取色用饱和度加权圆平均，丢弃近白 / 近黑；无彩度封面回落平均色。
function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return { h, s, l };
}

function hslToRgb(h, s, l) {
  const t = (((h % 360) + 360) % 360) / 360;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (v) => {
    let x = (v + 1) % 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  return {
    r: Math.round(f(t + 1 / 3) * 255),
    g: Math.round(f(t) * 255),
    b: Math.round(f(t - 1 / 3) * 255),
  };
}

// 兜底与混色共用主题 accent，别写死品牌红。
const THEME_ACCENT_RGB = hexToRgbParts(HUSH_THEME.accent).split(',').map((v) => parseInt(v, 10));

function artworkTrackColor(img) {
  const fallback = { r: THEME_ACCENT_RGB[0], g: THEME_ACCENT_RGB[1], b: THEME_ACCENT_RGB[2] };
  try {
    const n = 24;
    const ctx = sampleCtx(n);
    ctx.drawImage(img, 0, 0, n, n);
    const data = ctx.getImageData(0, 0, n, n).data;
    let hx = 0;
    let hy = 0;
    let sSum = 0;
    let wSum = 0;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      count++;
      rSum += data[i];
      gSum += data[i + 1];
      bSum += data[i + 2];
      const hsl = rgbToHsl(data[i], data[i + 1], data[i + 2]);
      if (hsl.l > 0.9 || hsl.l < 0.1) continue; // 近白 / 近黑：背景，不是主题色
      const w = hsl.s * hsl.s * Math.pow(1 - Math.abs(2 * hsl.l - 1), 1.5);
      if (w <= 0) continue;
      const rad = (hsl.h * Math.PI) / 180;
      hx += Math.cos(rad) * w;
      hy += Math.sin(rad) * w;
      sSum += hsl.s * w;
      wSum += w;
    }
    // 黑白 / 单色封面没有可用彩度：往主题 accent 混 55%。
    if (wSum < 0.05 || !count) {
      const avg = rgbToHsl(rSum / count, gSum / count, bSum / count);
      return mixTowardThemeAccent(hslToRgb(avg.h, Math.min(0.5, avg.s * 1.2), 0.6), 0.55);
    }
    const hue = ((Math.atan2(hy, hx) * 180) / Math.PI + 360) % 360;
    const sat = Math.min(0.78, (sSum / wSum) * 1.2);
    const rgb = hslToRgb(hue, sat, 0.58);
    const weight = sSum / wSum < 0.25 ? 0.3 : 0;
    return weight ? mixTowardThemeAccent(rgb, weight) : rgb;
  } catch {
    return fallback;
  }
}

// 封面色不足时往主题 accent 混：amount 0 原色，1 全主题色。
function mixTowardThemeAccent(rgb, amount) {
  const parts = THEME_ACCENT_RGB;
  if (parts.length !== 3 || parts.some((v) => !isFinite(v))) return rgb;
  const mix = (a, b) => Math.round(a + (b - a) * amount);
  return { r: mix(rgb.r, parts[0]), g: mix(rgb.g, parts[1]), b: mix(rgb.b, parts[2]) };
}

// :root inline 同时写整色和 RGB 分片；var() 拆不出分量，token / rgba() 吃分片。
function applyTrackColor(img) {
  const c = artworkTrackColor(img);
  const root = document.documentElement;
  root.style.setProperty('--hush-track-color', 'rgb(' + c.r + ', ' + c.g + ', ' + c.b + ')');
  root.style.setProperty('--hush-track-rgb', c.r + ', ' + c.g + ', ' + c.b);
}

function clearTrackColor() {
  const root = document.documentElement;
  root.style.removeProperty('--hush-track-color');
  root.style.removeProperty('--hush-track-rgb');
}

// 必须自己 new Image() + crossOrigin：amlbg 要读像素，页面 img 会污染 canvas。
// 传入 imageThumbUrl 改写过的最终 URL；带 8s 超时。
function loadCoverImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    const timer = window.setTimeout(() => reject(new Error('cover timeout')), 8000);
    const finish = (fn, value) => {
      clearTimeout(timer);
      fn(value);
    };
    img.onload = () => finish(resolve, img);
    img.onerror = () => finish(reject, new Error('cover load failed'));
    img.src = url;
  });
}

// 去重加载：重复进来会 ++backdropRun 作废上一次，慢网时一直加载不完。
let backdropLoadingUrl = '';
// 失败 URL 退避 15s，避免反复请求 / 闪色。
let backdropFailedUrl = '';
let backdropFailedAt = 0;
const BACKDROP_RETRY_MS = 15000;

async function updateBackdropCover() {
  const src = backdropCoverSrc(coverTargets);
  if (!src) return;
  const url = imageThumbUrl(src, BACKDROP_COVER_SIZE);
  if (url === backdropCoverUrl || url === backdropLoadingUrl) return;
  if (url === backdropFailedUrl && Date.now() - backdropFailedAt < BACKDROP_RETRY_MS) return;
  backdropLoadingUrl = url;
  const run = ++backdropRun;
  try {
    const img = await loadCoverImage(url);
    // 中途又换歌了：丢掉这次结果，避免背景闪回上一首
    if (run !== backdropRun) return;
    backdropCoverUrl = url;
    // 进度条颜色不依赖 amlbg（WebGL2 不可用时也要跟着封面变色）
    applyTrackColor(img);
    if (!backdrop) return;
    const stats = artworkStats(img);
    backdropLum = stats.lum;
    backdropChroma = stats.chroma;
    // 冻结时不换封面：crossfade 停在中间会鬼影；先存着，恢复播放再换。
    // 第一张必须画上去，否则加载时暂停会永远停在 amlbg 占位调色板。
    if (backdropFrozen && backdropHasCover) {
      pendingCoverImg = img;
      return;
    }
    backdropHasCover = true;
    backdrop.setCover(img);
    applyBackdropTuning();
    if (backdropFrozen) {
      // 冻结在首帧时也要用正 dt 把 crossfade 推进完，否则会停在占位调色板
      flushBackdropCrossfade();
      backdropQuiet(() => backdrop.renderOnce(0));
    }
  } catch {
    // 旧请求失败不能让新一轮吃退避
    if (run === backdropRun) {
      backdropFailedUrl = url;
      backdropFailedAt = Date.now();
    }
  } finally {
    // 旧请求回来不能清掉新一轮的加载标记，否则同一张封面会反复重下
    if (run === backdropRun && backdropLoadingUrl === url) backdropLoadingUrl = '';
  }
}

// esbuild 的 --global-name 给的是「模块导出对象」，类在 .MeshBackdrop / .default 上
function amlbgCtor() {
  const g = window.AMLbg;
  if (!g) return null;
  const ctor = g.MeshBackdrop || g.default || g;
  return typeof ctor === 'function' ? ctor : null;
}

// 配色两档：普通页低饱和 / 压暗随 lum；首页与全屏共用亮背景档（几乎不压暗，让 mesh 透出来）。
// 全屏里站点 25% 黑纱已摘除；过渡用 rAF 逐帧改 parameters，别直接 setParameters 跳变。
let tuneRaf = 0;
let tuneTarget = null;
const TUNE_KEYS = ['blackScrim', 'saturationScale', 'brightness'];

function cancelBackdropTween() {
  if (tuneRaf) {
    cancelAnimationFrame(tuneRaf);
    tuneRaf = 0;
  }
}

function tweenBackdropParams(target, duration) {
  if (!backdrop) return;
  // 同一目标过渡中：别从半途重新起步，否则收尾会多一段缓动。
  if (tuneRaf && tuneTarget && TUNE_KEYS.every((k) => Math.abs(tuneTarget[k] - target[k]) < 0.001)) return;
  cancelBackdropTween();
  tuneTarget = target;
  const from = {};
  TUNE_KEYS.forEach((k) => { from[k] = backdrop.parameters[k]; });
  const settled = TUNE_KEYS.every((k) => Math.abs(from[k] - target[k]) < 0.001);
  if (settled || !duration) {
    tuneTarget = null;
    backdrop.setParameters(target);
    return;
  }
  const t0 = performance.now();
  let lastFrozenPaint = 0;
  const step = () => {
    if (!backdrop) {
      tuneRaf = 0;
      tuneTarget = null;
      return;
    }
    const p = Math.min(1, (performance.now() - t0) / duration);
    const e = p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p); // easeInOutQuad
    const next = {};
    TUNE_KEYS.forEach((k) => { next[k] = from[k] + (target[k] - from[k]) * e; });
    backdrop.setParameters(next);
    // 冻结时 amlbg rAF 停：配色靠 ~15fps 补帧 + 收尾帧；别逐帧重绘。
    if (backdropFrozen) {
      const now = performance.now();
      if (p === 1 || now - lastFrozenPaint >= 66) {
        lastFrozenPaint = now;
        backdropQuiet(() => backdrop.renderOnce(0));
      }
    }
    tuneRaf = p < 1 ? requestAnimationFrame(step) : 0;
    if (p === 1) tuneTarget = null;
  };
  tuneRaf = requestAnimationFrame(step);
}

// 退出全屏时内容已淡入但 hush-vinyl-active 未摘，需显式指定普通页配色。
// 不能等类被摘掉。
function applyBackdropTuning(vinylOverride) {
  if (!backdrop) return;
  // hush-vinyl-leaving 过渡中不算全屏，否则换歌 / 恢复播放会跳回全屏档。
  const vinyl = typeof vinylOverride === 'boolean'
    ? vinylOverride
    : document.documentElement.classList.contains('hush-vinyl-active') &&
      !document.documentElement.classList.contains('hush-vinyl-leaving');
  const lum = backdropLum;
  const chroma = backdropChroma;
  const bareCover = vinyl || (typeof homePageActive === 'function' && homePageActive());
  const target = bareCover
    ? {
        // 首页 / 全屏共用：几乎不压暗，让 mesh 透出来当「亮背景」
        blackScrim: clampNum(0.06 + chroma * 0.16, 0.06, 0.26),
        saturationScale: 1.75,
        brightness: 1.08,
      }
    : {
        blackScrim: clampNum(0.56 + lum * 0.22, 0.56, 0.8),
        saturationScale: 1.15,
        brightness: 1,
      };
  tweenBackdropParams(target, 320);
}

// 播放联动：在播 → 流动；暂停 → 冻结并补帧。隔离世界读不到站点 store，按 audio → mediaSession → 按钮猜，拿不到当在播。
// 媒体事件用捕获阶段（play / pause 不冒泡）+ 按钮 MutationObserver + 1.5s 轮询；resize / 重新可见要 renderOnce(0)。
const PLAY_STATE_POLL = 1500;
const PLAYBACK_EVENTS = ['play', 'pause', 'ended', 'emptied', 'loadedmetadata'];

let playStateTimer = 0;
let canvasResizeObserver = null;
let playStateObserver = null;
let playStateTargets = [];
let playStateEventsBound = false;
let backdropFrozen = false;

// 播放状态：audio → mediaSession → 按钮；拿不到给 null（当作在播）。
// 站点有预加载空壳 / 试听 / 广告的 audio：先认稳定 id #audio，其余按状态打分。
// mediaSession 可能过期，排在 audio 后面。
function mediaSessionPaused() {
  try {
    const state = navigator.mediaSession && navigator.mediaSession.playbackState;
    if (state === 'playing') return false;
    if (state === 'paused') return true;
  } catch {
    /* ignore */
  }
  return null;
}

function mediaPaused() {
  // 站点自己的播放器元素优先（稳定 id），别被试听/广告的同名元素骗了
  const own = document.getElementById('audio');
  if (own && typeof own.paused === 'boolean' && (own.currentSrc || own.src)) return own.paused;
  const els = document.querySelectorAll('audio, video');
  let best = null;
  let bestScore = -1;
  for (let i = 0; i < els.length; i++) {
    const el = els[i];
    const src = el.currentSrc || el.src;
    if (!src) continue; // 空壳播放器不算
    if (typeof el.paused !== 'boolean') continue;
    const score = (el.paused ? 0 : 4) + (el.currentTime > 0 ? 2 : 0) + (el.readyState > 0 ? 1 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = el;
    }
  }
  return best ? best.paused : null;
}

function buttonPaused() {
  // 普通 / 全屏两套按钮；不可见的那套常留旧图标，会给相反答案，只取可见的。
  const all = document.querySelectorAll(PLAY_PAUSE_SELECTOR);
  let btn = null;
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      btn = el;
      break;
    }
  }
  if (!btn) btn = all[0] || null;
  if (!btn) return null;
  // 先读 class / aria-label / title，认不出才读 innerHTML（贵一个量级）。
  const icon = btn.querySelector('[class*="cmd-icon"], i, svg');
  // 不要拼 btn 自身 class：「play-pause-btn」里天然含 pause，会误判成一直在播放
  const cheap =
    (icon ? icon.getAttribute('class') || '' : '') +
    ' ' +
    (btn.getAttribute('aria-label') || '') +
    ' ' +
    (btn.getAttribute('title') || '');
  if (/pause|暂停/i.test(cheap)) return false;
  if (/cmd-icon-play|icon-play|播放/i.test(cheap)) return true;
  const full = cheap + ' ' + (btn.innerHTML || '');
  if (/pause|暂停|正在播放/i.test(full)) return false;
  if (/cmd-icon-play|icon-play|播放/i.test(full)) return true;
  return null;
}

// true = 在播，false = 已暂停，null = 拿不准（调用方当作在播，宁可不冻结）
function playerRunning() {
  const media = mediaPaused();
  if (media !== null) return !media;
  const session = mediaSessionPaused();
  if (session !== null) return !session;
  const btn = buttonPaused();
  if (btn !== null) return !btn;
  return null;
}

// 冻结前推完 crossfade，否则暂停期停在双图叠帧。
// 注意：必须用非零 dt（dt=0 不推进 crossfadeProgress），帧数要少。
function flushBackdropCrossfade() {
  if (!backdrop) return false;
  let ran = false;
  backdropQuiet(() => {
    for (let i = 0; i < 8 && (backdrop.pendingHold || backdrop.crossfadeProgress < 1); i++) {
      backdrop.renderOnce(0.12);
      ran = true;
    }
  });
  return ran;
}

function repaintFrozenBackdrop() {
  if (!backdrop || !backdropFrozen) return;
  backdropQuiet(() => { if (!flushBackdropCrossfade()) backdrop.renderOnce(0); });
}

function setBackdropFrozen(frozen) {
  if (!backdrop || frozen === backdropFrozen) return;
  backdropFrozen = frozen;
  backdropQuiet(() => {
    if (frozen) {
      flushBackdropCrossfade();
      backdrop.pause();
    } else {
      backdrop.play();
      // 暂停期间换过的封面，现在补上（连 crossfade 一起恢复）
      if (pendingCoverImg) {
        backdrop.setCover(pendingCoverImg);
        pendingCoverImg = null;
        applyBackdropTuning();
      }
    }
  });
}

function syncPlaybackState() {
  const running = playerRunning();
  // 全屏封面的大小跟着播放状态走（播放 1 / 暂停 0.67）：只在 <html> 上挂一个类，CSS 自己过渡。
  // 必须在 backdrop 的空判断之前：背景没建起来时这个也要对。拿不准（null）当在播。
  document.documentElement.classList.toggle('hush-playing', running !== false);
  if (!backdrop) return;
  setBackdropFrozen(running === false); // 拿不准（null）→ 不冻结
}

// 站点是 SPA：底栏会整棵换掉，观察器要跟着换目标。
function ensurePlayStateObserver() {
  const els = Array.prototype.slice.call(document.querySelectorAll(PLAY_PAUSE_SELECTOR));
  if (!observerStale(playStateObserver, playStateTargets, els)) return;
  if (playStateObserver) playStateObserver.disconnect();
  playStateObserver = null;
  playStateTargets = els;
  if (!els.length) return;
  playStateObserver = new MutationObserver(syncPlaybackState);
  els.forEach((el) =>
    playStateObserver.observe(el, { attributes: true, childList: true, subtree: true, characterData: true })
  );
}

function onBackdropResize() {
  // 先让 amlbg resize 跑完，它会清空画布。
  requestAnimationFrame(repaintFrozenBackdrop);
}

function onBackdropVisibility() {
  syncPlaybackState();
  if (!document.hidden) requestAnimationFrame(repaintFrozenBackdrop);
}

function startPlaybackSync() {
  // 画布尺寸变化会清空冻结内容；amlbg 只听 window resize，这里盯 canvas 补帧。
  if (!canvasResizeObserver && typeof ResizeObserver === 'function' && backdrop) {
    canvasResizeObserver = new ResizeObserver(() => {
      if (backdropFrozen) requestAnimationFrame(repaintFrozenBackdrop);
    });
    canvasResizeObserver.observe(backdrop.canvas);
  }
  syncPlaybackState();
  ensurePlayStateObserver();
  if (!playStateEventsBound) {
    playStateEventsBound = true;
    // 媒体事件不冒泡，用捕获阶段在 document 上收
    PLAYBACK_EVENTS.forEach((type) =>
      document.addEventListener(type, syncPlaybackState, true)
    );
    window.addEventListener('resize', onBackdropResize);
    document.addEventListener('visibilitychange', onBackdropVisibility);
  }
  if (playStateTimer) return;
  playStateTimer = window.setInterval(() => {
    if (document.hidden) return; // 后台标签页不扫 DOM；恢复可见时 onBackdropVisibility 会补一次
    ensurePlayStateObserver();
    syncPlaybackState();
  }, PLAY_STATE_POLL);
}

function stopPlaybackSync() {
  backdropFrozen = false;
  document.documentElement.classList.remove('hush-playing');
  if (canvasResizeObserver) {
    canvasResizeObserver.disconnect();
    canvasResizeObserver = null;
  }
  if (playStateTimer) {
    clearInterval(playStateTimer);
    playStateTimer = 0;
  }
  if (playStateObserver) {
    playStateObserver.disconnect();
    playStateObserver = null;
  }
  playStateTargets = [];
  if (playStateEventsBound) {
    playStateEventsBound = false;
    PLAYBACK_EVENTS.forEach((type) =>
      document.removeEventListener(type, syncPlaybackState, true)
    );
    window.removeEventListener('resize', onBackdropResize);
    document.removeEventListener('visibilitychange', onBackdropVisibility);
  }
}

function startBackdrop() {
  // 播放状态同步（背景冻结 + 全屏封面大小）跟背景画布无关：画布建不起来也要跑，
  // 所以放在最前面，别等 WebGL 初始化成功。
  startPlaybackSync();
  if (backdrop) return;
  const Ctor = amlbgCtor();
  if (!Ctor) {
    // vendor 没加载也要更新封面色。
    updateBackdropCover();
    return;
  }
  const host = ensureBackdropHost();
  const canvas = host.querySelector('canvas');
  try {
    backdrop = new Ctor(canvas, {
      autoStart: false,
      parameters: {
        // 帧率 / 渲染倍率 / 流动速度 / motion 都是文件头的那几个常量，别在这里写数字
        renderScale: BACKDROP_RENDER_SCALE,
        framesPerSecond: BACKDROP_FPS,
        speed: BACKDROP_SPEED,
        motion: BACKDROP_MOTION,
        // 封面未到前先给普通页档；两档由 applyBackdropTuning() 算。
        blackScrim: 0.67,
        saturationScale: 1.15,
        brightness: 1,
        colorGrade: true,
      },
    });
  } catch {
    backdrop = null;
    host.remove();
    updateBackdropCover();
    return;
  }
  host.classList.add('hush-on');
  backdrop.play();
  // 画布一建起来就先按当前场景（首页 / 全屏 / 普通页）调好配色：
  // 首次同步可能早于画布创建，那一次 tuning 是空跑的，不能只依赖换封面时补。
  applyBackdropTuning();
  updateBackdropCover();
  // 画布刚建好后再同步一次播放状态：首屏若已暂停要立刻冻结并挂上 canvas ResizeObserver
  startPlaybackSync();
}

function stopBackdrop() {
  backdropRun++;
  cancelBackdropTween();
  tuneTarget = null;
  stopPlaybackSync();
  if (backdrop) {
    backdropQuiet(() => backdrop.destroy());
    backdrop = null;
  }
  backdropCoverUrl = '';
  backdropLoadingUrl = '';
  backdropFailedUrl = '';
  backdropFailedAt = 0;
  pendingCoverImg = null;
  backdropHasCover = false;
  // 统计值复位，避免重开闪旧色。
  backdropLum = 0.5;
  backdropChroma = 0.4;
  clearTrackColor();
  if (coverObserver) {
    coverObserver.disconnect();
    coverObserver = null;
  }
  coverTargets = [];
  if (coverTimer) {
    clearTimeout(coverTimer);
    coverTimer = 0;
  }
  if (backdropKickTimer) {
    clearTimeout(backdropKickTimer);
    backdropKickTimer = 0;
  }
  const host = document.getElementById(BACKDROP_ID);
  if (host) host.remove();
}

// 换歌改 <img src>（不是 childList），要单独盯；站点重渲染很频繁。
// observerStale() 只在目标换成另一批时重建，两个观察器共用。

function ensureBackdropWatcher() {
  const imgs = Array.prototype.slice.call(document.querySelectorAll(BACKDROP_COVER_SELECTOR));
  if (!observerStale(coverObserver, coverTargets, imgs)) return coverTargets;
  if (coverObserver) coverObserver.disconnect();
  coverObserver = null;
  coverTargets = imgs;
  if (!imgs.length) return coverTargets;
  coverObserver = new MutationObserver(() => {
    if (coverTimer) return;
    coverTimer = window.setTimeout(() => {
      coverTimer = 0;
      updateBackdropCover();
    }, 150);
  });
  imgs.forEach((img) => coverObserver.observe(img, { attributes: true, attributeFilter: ['src'] }));
  return coverTargets;
}

// 首屏可能在监听挂好前渲染完，启用后补几次，拿到封面就停。
function kickBackdrop() {
  if (backdropKickTimer) return;
  backdropKickTries = 0;
  const tick = () => {
    backdropKickTimer = 0;
    // 不依赖 backdrop：进度条颜色要独立于 WebGL2 能不能起来
    if (backdropCoverUrl) return;
    if (backdropKickTries++ >= 8) return;
    const targets = ensureBackdropWatcher();
    updateBackdropCover(); // 挂上观察器不等于已经把封面喂进去了
    // 已有观察目标后，src 变化交给 MutationObserver。
    if (targets && targets.length) return;
    backdropKickTimer = window.setTimeout(tick, 1200);
  };
  backdropKickTimer = window.setTimeout(tick, 900);
}
