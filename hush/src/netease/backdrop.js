// Hush — 背景层
// vendor/amlbg.js（AGPL-3.0）的接线：把当前封面喂给 Apple Music 式动画 mesh。
// 对外：startBackdrop / stopBackdrop / updateBackdropCover / kickBackdrop / applyBackdropTuning。

// ─────────────────────────────────────────────────────────────
// 整页背景：amlbg（vendor/amlbg.js，AGPL-3.0）复刻的 Apple Music 动画背景
// Apple 的 web 版不是「提取几个主色画渐变」，而是把封面复制成 4 层
// （125% / 80% / 50% / 25% 视口宽）、各自旋转/公转，再叠 twist 扭曲 +
// 高斯 bloom + 饱和度 ×2.75，全在 GPU 上跑。amlbg 就是这个效果的
// WebGL2 复刻（含 pinch mesh、color grade、crossfade、dither），
// 所以这里**不自己造轮子**，只做四件事：
//   1) 建一个 fixed canvas 当最底层
//   2) 换歌时把封面丢给 setCover()
//   3) 播放联动：在播才流动，暂停就冻结（见下面的 startPlaybackSync）
//   4) 关掉开关时 destroy
// 封面用 512×512 的缩略图（几十 KB，反正会被糊掉）；必须是我们自己
// new Image() + crossOrigin 的（CDN 有 ACAO: *），因为 amlbg 内部要
// canvas 读像素做调色板，页面里那张 img 跨域无 CORS 会 taint canvas。
// 封面采样出来的颜色还会写给全站的两个 CSS 变量（进度条 / 爱心 / 按钮 /
// 玻璃淡染都吃它们），见 applyTrackColor()。
// ─────────────────────────────────────────────────────────────
const BACKDROP_ID = 'hush-backdrop';

// ─────────────────────────────────────────────────────────────
// 可调档位（就这五个数，改这里就够了，不要散落到后面）
// ─────────────────────────────────────────────────────────────
// 一帧的 GPU 成本由「像素量」决定，和帧率无关；fps 只是每秒画几次。
// 用户机器实测（Iris Xe / 2560×1440）：renderScale 1.0 ≈ 2ms/帧，
// 所以 30fps ≈ 6% GPU 时间、60fps ≈ 12%。取 0.85 是为了把像素量降到 72%，
// 60fps 下总开销 ≈ 原来的 1.4 倍 —— 整层本来就是糊的，0.85 肉眼看不出来。
const BACKDROP_FPS = 60;
const BACKDROP_RENDER_SCALE = 0.85;
// 流动速度：amlbg 的 time 增量倍率。封面的三层自转周期写死在 120s / 70s / 90s，
// 1.35 大约是「一分钟能看出来在动」的手感，再快就躁了。
const BACKDROP_SPEED = 1.35;
// motion: 'exciting' 才会打开 pinch/warp（Apple 那片流动感的主要来源）。
// 'auto' 时 amlbg 用 isBehindLyrics（我们没设）= false，pinchMix 恒为 0，
// 网格是被拉伸的平面，只剩极慢的自转 —— 这就是之前「感觉不动」的根因。
const BACKDROP_MOTION = 'exciting';

// 取封面的优先级：底栏小缩略图 → 全屏封面 → 播客封面
const BACKDROP_COVER_SELECTOR =
  '[class*="DefaultBarWrapper"] [class*="vinylImgCls"] img, ' +
  '[class*="VinylCoverContainer"] [class*="CenterImg"][class*="Cover"] img, ' +
  '[class*="VoiceCoverContainer"] .cover img';
const BACKDROP_COVER_SIZE = 512;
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
// 冻结期间换的那张封面：恢复播放时再交给 amlbg
let pendingCoverImg = null;
// amlbg 是否已经拿到过封面（决定冻结时要不要照样画第一张）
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

// 当前封面的 src。优先用观察器已经算好的 coverTargets（每 400ms 一次同步里
// 原来会用同一个选择器把全文档扫两遍：保证观察器一次、读 src 再一次）。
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

// 采样画布：一块复用的小画布，避免每次换歌都新建 canvas（一次性 canvas 上的
// willReadFrequently 也没有意义）。两次采样共用它，各自设尺寸即可。
let sampleCanvas = null;
function sampleCtx(n) {
  if (!sampleCanvas) {
    sampleCanvas = document.createElement('canvas');
    sampleCanvas.getContext('2d', { willReadFrequently: true });
  }
  sampleCanvas.width = n;
  sampleCanvas.height = n;
  return sampleCanvas.getContext('2d', { willReadFrequently: true });
}

// 封面统计（16×16 就够，读像素的成本可以忽略）：
//   lum    —— 平均亮度：亮封面要多压一点，不然糊成一片白；
//   chroma —— 平均彩度（max-min）/max：大红大紫的封面天生就吵，要多压一点。
// 两个数一起决定压暗量，换歌时观感（白字对比度 + 鲜艳程度）基本恒定。
// 读不了像素（理论上不会）就当中等值。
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
  } catch (e) {
    return fallback;
  }
}

// ─────────────────────────────────────────────────────────────
// 进度条颜色：普通底栏 + 全屏底栏共用一个「歌曲色」
// 站点自己的做法（反编译 hybrid/app.js 确认）：全屏底栏的滑块上内联
//   --track-color: linear-gradient(90deg, rgba(主色, 0.1), 主色)
// 也就是用户不喜欢的「前端透明」；普通底栏则根本不用主色，用固定的
//   colorSecondary1_1/1_2（= 我们的 Apple 红）。
// 用户要两边都跟着封面变色、都不要前端透明，所以这里从封面自己采一个实色，
// 写到 <html> 的 --hush-track-color，SKIN_CSS 用它盖掉 .track 的 background
// （两边吃同一个值，进出全屏不会变色）。封面用的是我们自己 crossOrigin
// 加载的那张 512 缩略图（页面里那张 <img> 没 CORS，画到 canvas 会把 canvas 弄脏）。
// 取色：色相做「饱和度加权」的圆平均（多色封面才不会平均成灰）。近白 / 近黑
// 像素丢掉 —— 白底、米色背景占地很大但不是封面的「主题色」，平均进去会把
// 绿色封面拉成黄色；亮度给一个固定值，颜色比站点原生的更饱满一点。
// 纯黑白 / 极暗淡封面没有可用的饱和度 → 回落到平均色（偏灰），不硬凑颜色。
// ─────────────────────────────────────────────────────────────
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

function artworkTrackColor(img) {
  const fallback = { r: 250, g: 45, b: 72 }; // 强调色：还没取到色时别闪一下别的颜色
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
      // 越艳、越靠近中间亮度的像素，越能代表封面的「品牌色」
      const w = hsl.s * hsl.s * Math.pow(1 - Math.abs(2 * hsl.l - 1), 1.5);
      if (w <= 0) continue;
      const rad = (hsl.h * Math.PI) / 180;
      hx += Math.cos(rad) * w;
      hy += Math.sin(rad) * w;
      sSum += hsl.s * w;
      wSum += w;
    }
    // 黑白 / 单色封面：没有可用的彩度。以前回落到灰色，但 v7.2.0 起这个颜色
    // 还负责全站的按钮 / 图标强调色，一片灰会很难看 —— 往 Omarchy 主题的 accent
    // 混 55%，得到「同一首单色封面 + 主题蓝」的稳定感。
    if (wSum < 0.05 || !count) {
      const avg = rgbToHsl(rSum / count, gSum / count, bSum / count);
      return mixTowardThemeAccent(hslToRgb(avg.h, Math.min(0.5, avg.s * 1.2), 0.6), 0.55);
    }
    const hue = ((Math.atan2(hy, hx) * 180) / Math.PI + 360) % 360;
    const sat = Math.min(0.78, (sSum / wSum) * 1.2);
    // L 从 0.56 提到 0.58：强调色现在也用在文字 / 小图标上，略亮一点更清楚
    const rgb = hslToRgb(hue, sat, 0.58);
    // 很淡的封面（彩度低）也往主题 accent 掺一点，避免按钮发灰
    const weight = sSum / wSum < 0.25 ? 0.3 : 0;
    return weight ? mixTowardThemeAccent(rgb, weight) : rgb;
  } catch (e) {
    return fallback;
  }
}

// 把颜色往主题 accent 混：amount 0 = 原色，1 = 完全是主题 accent。
// 用在「封面色不足以当强调色」的两个分支（黑白封面 / 极淡封面）。
const THEME_ACCENT_RGB = hexToRgbParts(HUSH_THEME.accent).split(',').map((v) => parseInt(v, 10));

function mixTowardThemeAccent(rgb, amount) {
  const parts = THEME_ACCENT_RGB;
  if (parts.length !== 3 || parts.some((v) => !isFinite(v))) return rgb;
  const mix = (a, b) => Math.round(a + (b - a) * amount);
  return { r: mix(rgb.r, parts[0]), g: mix(rgb.g, parts[1]), b: mix(rgb.b, parts[2]) };
}

// 写到 :root（inline，优先级最高）；SKIN_CSS 里的 var(--hush-track-color, 红) 吃它。
// 同时写一份分片版：token 表 / 玻璃淡染都要拼 rgba()，而 var() 没法拆开取分量。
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

// 自己的 Image + crossOrigin（amlbg 会读像素，必须是 CORS-clean 的图）；
// 带超时，避免偶发情况下 decode 永远不回来把整条流程卡住。
// 传进来的必须是最终 URL（已经过 imageThumbUrl 改写成 512 缩略图）。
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

// 正在加载的封面 URL：进度条的时/分/秒每秒都在变，applyRenames 每秒都会调进来，
// 没有这个标记的话同一张封面会被反复重启（每次 ++backdropRun 都会作废上一次），
// 网速慢时背景可能一直加载不完。
let backdropLoadingUrl = '';
// 加载失败的 URL + 时间：失败不退避的话，400ms 一次的同步会变成每秒 2~3 次请求
// （封面 404 / CDN 抖动时最明显），进度条颜色也会闪回红色。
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
    // 暂停中（冻结）不换画面：amlbg 的换封面是 crossfade，单帧停在中间会是两张图
    // 叠在一起的鬼影。先把图存着，恢复播放时再一起换（见 setBackdropFrozen）。
    // 例外：**第一张**封面必须画上去 —— 否则「页面加载时就是暂停态」会永远停在
    // amlbg 的占位调色板上；首帧没有 previousArtwork，amlbg 自己会直接画 current，
    // 不存在半张图的鬼影。
    if (backdropFrozen && backdropHasCover) {
      pendingCoverImg = img;
      return;
    }
    backdropHasCover = true;
    backdrop.setCover(img);
    applyBackdropTuning();
  } catch (e) {
    backdropFailedUrl = url;
    backdropFailedAt = Date.now();
  } finally {
    if (backdropLoadingUrl === url) backdropLoadingUrl = '';
  }
}

// esbuild 的 --global-name 给的是「模块导出对象」，类在 .MeshBackdrop / .default 上
function amlbgCtor() {
  const g = window.AMLbg;
  if (!g) return null;
  const ctor = g.MeshBackdrop || g.default || g;
  return typeof ctor === 'function' ? ctor : null;
}

// 两种场景两套颜色（用户要求「反过来」：全屏鲜艳、和封面拉开差距；普通页别这么鲜艳，要读字）：
//   普通页 —— 低饱和（1.15）+ 正常亮度 + 压得比较狠：背景只是氛围，卡片和文字是主角；
//             压暗量随封面亮度走（lum 越大越压），淡封面不会糊成一片白。
//   全屏   —— 高饱和（1.9）+ 略提亮 + 几乎只看彩度：浓、亮，跟封面拉开明度差，封面才跳出来；
//             彩度高（大红大紫）要多压（实测红封面 0.42 太炸、0.53 刚好），
//             彩度低（黑白 / 白底封面）要少压（压到 0.6 就只剩一片中灰）。
// 站点那层 25% 黑纱已经在全屏里摘掉了，所以 scrim 是唯一变量。
// 配色过渡：全屏档和普通页档差别挺大，直接 setParameters 会像"啪"地换了个色，
// 尤其在退出全屏时（页面正在淡入，背景却晚半秒才变暗）。这里用 rAF 把三个颜色
// 参数插值过去 —— amlbg 每帧从 parameters 读值，所以逐帧改就是平滑过渡。
let tuneRaf = 0;

function cancelBackdropTween() {
  if (tuneRaf) {
    cancelAnimationFrame(tuneRaf);
    tuneRaf = 0;
  }
}

function tweenBackdropParams(target, duration) {
  if (!backdrop) return;
  cancelBackdropTween();
  const keys = ['blackScrim', 'saturationScale', 'brightness'];
  const from = {};
  keys.forEach((k) => { from[k] = backdrop.parameters[k]; });
  const settled = keys.every((k) => Math.abs(from[k] - target[k]) < 0.001);
  if (settled || !duration) {
    backdrop.setParameters(target);
    return;
  }
  const t0 = performance.now();
  const step = () => {
    if (!backdrop) {
      tuneRaf = 0;
      return;
    }
    const p = Math.min(1, (performance.now() - t0) / duration);
    const e = 1 - (1 - p) * (1 - p); // easeOutQuad
    const next = {};
    keys.forEach((k) => { next[k] = from[k] + (target[k] - from[k]) * e; });
    backdrop.setParameters(next);
    tuneRaf = p < 1 ? requestAnimationFrame(step) : 0;
  };
  tuneRaf = requestAnimationFrame(step);
}

// vinylOverride：退出全屏时页面内容已经淡入，但 hush-vinyl-active 还没撤，
// 这时要能显式指定"切到普通页那套配色"，不能等类被摘掉。
function applyBackdropTuning(vinylOverride) {
  if (!backdrop) return;
  const vinyl = typeof vinylOverride === 'boolean'
    ? vinylOverride
    : document.documentElement.classList.contains('hush-vinyl-active');
  const lum = backdropLum;
  const chroma = backdropChroma;
  // 全屏档：几乎只看彩度 —— 彩度高（大红大紫）要多压，不然刺眼；彩度低
  // （黑白 / 白底封面）要少压，压到 0.6 就只剩一片中灰，那点若隐若现的
  // 暖色/冷色就透不出来了。普通页档：低饱和 + 正常亮度 + 压得狠一点，方便读字。
  const target = vinyl
    ? {
        blackScrim: clampNum(0.28 + chroma * 0.36, 0.28, 0.62),
        saturationScale: 1.9,
        brightness: 1.02,
      }
    : {
        blackScrim: clampNum(0.56 + lum * 0.22, 0.56, 0.8),
        saturationScale: 1.15,
        brightness: 1,
      };
  tweenBackdropParams(target, 280);
}

// ─────────────────────────────────────────────────────────────
// 播放联动：在播 → 流动；暂停 → 冻结
//
// 用户要求「播放才流动，否则不流动」。amlbg 自带 pause()/play()，缺的只是
// 「当前在不在播」这个信号。content script 在隔离世界，读不到站点的 store，
// 所以按可靠性从高到低逐级猜，全都拿不到就**当作在播**——
// 宁可不冻结，也不要出现「音乐在放、背景却死了」：
//   1) DOM 里真有 <audio>/<video>：它的 paused 是唯一权威值
//   2) 播/暂停按钮的图标（cmd-icon-pause ⇄ cmd-icon-play）或 aria-label / title
//   3) 兜底 = 在播
// 触发：媒体事件的**捕获阶段**（play / pause 不冒泡，捕获能收到）+
// 按钮上的 MutationObserver + 1.5s 慢轮询（SPA 重渲染后重新绑定，顺便纠错）。
//
// 冻结用 pause() + 补一帧：amlbg 只是停下 rAF，画布最后一帧留在合成层里；
// 只有画布尺寸真的变了才会被清空，所以 resize / 重新可见时补一次 renderOnce(0)。
// ─────────────────────────────────────────────────────────────
const PLAY_STATE_BUTTON = 'button.play-pause-btn, [id="btn_pc_minibar_play"]';
const PLAY_STATE_POLL = 1500;

let playStateTimer = 0;
let canvasResizeObserver = null;
let playStateObserver = null;
let playStateTargets = [];
let playStateEventsBound = false;
let backdropFrozen = false;

// 播放状态：按「权威性」从高到低问，拿不到就给 null（调用方把 null 当作在播）。
//   1) <audio>/<video>.paused —— 唯一与「真的在出声」一致的值（ended 也算暂停）。
//      多个时不能只看第一个：站点可能有预加载空壳、试听、广告的 audio，
//      所以按「在播 > 播过 > 加载过」打分挑一个，并且先认站点稳定 id #audio；
//   2) navigator.mediaSession.playbackState —— 只有页面自己会写，可能过期，
//      所以只当兜底（它排在 audio 前面时会掩盖真相：站点忘了更新就永不冻结）；
//   3) 播/暂停按钮（取可见的那一个）的 aria-label / title / 图标 class / 自己的状态类；
//   4) 全拿不到 → null。
function mediaSessionPaused() {
  try {
    const state = navigator.mediaSession && navigator.mediaSession.playbackState;
    if (state === 'playing') return false;
    if (state === 'paused') return true;
  } catch (e) {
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
    // 正在播 / 播过的优先；其次是加载过的；最后才用「面包屑」
    const score = (el.paused ? 0 : 4) + (el.currentTime > 0 ? 2 : 0) + (el.readyState > 0 ? 1 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = el;
    }
  }
  return best ? best.paused : null;
}

function buttonPaused() {
  // 站点有「普通底栏 + 全屏底栏」两套按钮，取第一个可见的那个
  // （不可见的那套往往还留着上一次的图标，会给出相反答案）。
  const all = document.querySelectorAll(PLAY_STATE_BUTTON);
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
  // 先试便宜的：图标子元素的 class / aria-label / title。
  // 只有这三样都认不出来时才读 innerHTML（整棵按钮序列化成字符串，贵一个量级）。
  const icon = btn.querySelector('[class*="cmd-icon"], i, svg');
  const cheap =
    (icon ? icon.getAttribute('class') || '' : '') +
    ' ' +
    (btn.getAttribute('class') || '') +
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

// crossfade 跑到一半就暂停 = 整个暂停期停在「两张图叠着」的那一帧。
// 注意：必须用非零 dt 推（dt=0 的 _advance 不推进 crossfadeProgress），
// 而且帧数要少（每帧都是整条 GPU 管线，40 帧同步跑会让"按暂停"肉眼可见地卡）。
function flushBackdropCrossfade() {
  if (!backdrop) return false;
  let ran = false;
  try {
    for (let i = 0; i < 4 && (backdrop.pendingHold || backdrop.crossfadeProgress < 1); i++) {
      backdrop.renderOnce(0.12);
      ran = true;
    }
  } catch (e) {
    /* ignore */
  }
  return ran;
}

function repaintFrozenBackdrop() {
  if (!backdrop || !backdropFrozen) return;
  try {
    if (!flushBackdropCrossfade()) backdrop.renderOnce(0);
  } catch (e) {
    /* ignore */
  }
}

function setBackdropFrozen(frozen) {
  if (!backdrop || frozen === backdropFrozen) return;
  backdropFrozen = frozen;
  try {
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
  } catch (e) {
    /* ignore */
  }
}

function syncPlaybackState() {
  if (!backdrop) return;
  const running = playerRunning();
  setBackdropFrozen(running === false); // 拿不准（null）→ 不冻结
}

// 站点是 SPA：底栏可能整棵换掉，观察器要跟着换目标（和封面观察器同一个套路）
function ensurePlayStateObserver() {
  const els = Array.prototype.slice.call(document.querySelectorAll(PLAY_STATE_BUTTON));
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
  // 让 amlbg 自己的 resize 先跑完（它会改画布尺寸 → 内容清空）
  requestAnimationFrame(repaintFrozenBackdrop);
}

function onBackdropVisibility() {
  syncPlaybackState();
  if (!document.hidden) requestAnimationFrame(repaintFrozenBackdrop);
}

function startPlaybackSync() {
  backdropFrozen = false;
  // 画布尺寸变化（DPR / 滚动条 / 容器变化）会把冻结中的内容清空，
  // 而 amlbg 自己只监听 window resize —— 这里盯 canvas 本身补一帧。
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
    ['play', 'pause', 'ended', 'emptied', 'loadedmetadata'].forEach((type) =>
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
    ['play', 'pause', 'ended', 'emptied', 'loadedmetadata'].forEach((type) =>
      document.removeEventListener(type, syncPlaybackState, true)
    );
    window.removeEventListener('resize', onBackdropResize);
    document.removeEventListener('visibilitychange', onBackdropVisibility);
  }
}

function startBackdrop() {
  if (backdrop) return;
  const Ctor = amlbgCtor();
  if (!Ctor) {
    // vendor 没加载（理论上不会）：进度条颜色照样要能跟着封面变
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
        // 颜色：封面还没到之前先给普通页那套；真正的两套参数（普通页 / 全屏）
        // 由 applyBackdropTuning() 按封面亮度 / 彩度算
        blackScrim: 0.67,
        saturationScale: 1.15,
        brightness: 1,
        colorGrade: true,
      },
    });
  } catch (e) {
    backdrop = null;
    host.remove();
    updateBackdropCover();
    return;
  }
  host.classList.add('hush-on');
  backdrop.play();
  updateBackdropCover();
  startPlaybackSync();
}

function stopBackdrop() {
  backdropRun++;
  cancelBackdropTween();
  stopPlaybackSync();
  if (backdrop) {
    try {
      backdrop.destroy();
    } catch (e) {
      /* ignore */
    }
    backdrop = null;
  }
  backdropCoverUrl = '';
  backdropLoadingUrl = '';
  backdropFailedUrl = '';
  backdropFailedAt = 0;
  pendingCoverImg = null;
  backdropHasCover = false;
  // 统计值也复位，免得刚重开时用上一首歌的压暗量闪一下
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

// 换歌时封面是 <img src> 变化（不是 childList），单独盯这几个 img
// 站点重渲染很频繁（每次导航、每次列表刷新），观察器只在「目标元素换成另一批」
// 时才需要重建；这个判断两个观察器都要用，抽出来。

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

// 首屏可能在我们挂好监听前就渲染完了（之后不再有 mutation），
// 启用后再补几次，拿到封面就停。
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
    // 观察器已经挂上目标了：之后 src 变化由 MutationObserver 负责，重试链可以收工
    if (targets && targets.length) return;
    backdropKickTimer = window.setTimeout(tick, 1200);
  };
  backdropKickTimer = window.setTimeout(tick, 900);
}


