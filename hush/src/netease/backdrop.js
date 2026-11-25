// Hush — 背景层
// vendor/amlbg.js（AGPL-3.0）的接线：把当前封面喂给 Apple Music 式动画 mesh。
// 对外：startBackdrop / stopBackdrop / updateBackdropCover / kickBackdrop / applyBackdropTuning。

// ─────────────────────────────────────────────────────────────
// 整页背景：amlbg（vendor/amlbg.js，AGPL-3.0）复刻的 Apple Music 动画背景
// Apple 的 web 版不是「提取几个主色画渐变」，而是把封面复制成 4 层
// （125% / 80% / 50% / 25% 视口宽）、各自旋转/公转，再叠 twist 扭曲 +
// 高斯 bloom + 饱和度 ×2.75，15fps 全在 GPU 上跑。amlbg 就是这个效果的
// WebGL2 复刻（含 pinch mesh、color grade、crossfade、dither），
// 所以这里**不自己造轮子**，只做三件事：
//   1) 建一个 fixed canvas 当最底层
//   2) 换歌时把封面丢给 setCover()
//   3) 关掉开关时 destroy（全屏不暂停：背景就是这层 mesh，停了会变黑）
// 封面用 512×512 的缩略图（几十 KB，反正会被糊掉）；必须是我们自己
// new Image() + crossOrigin 的（CDN 有 ACAO: *），因为 amlbg 内部要
// canvas 读像素做调色板，页面里那张 img 跨域无 CORS 会 taint canvas。
// ─────────────────────────────────────────────────────────────
const BACKDROP_ID = 'hush-backdrop';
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

// 把封面 URL 换成固定尺寸的缩略图（背景会被糊掉，不需要原图）
function coverThumbUrl(src) {
  const s = String(BACKDROP_COVER_SIZE);
  if (/thumbnail=\d+y\d+/i.test(src)) return src.replace(/thumbnail=\d+y\d+/i, 'thumbnail=' + s + 'y' + s);
  return src + (src.indexOf('?') === -1 ? '?' : '&') + 'imageView=&thumbnail=' + s + 'y' + s;
}

function backdropCoverSrc() {
  const imgs = document.querySelectorAll(BACKDROP_COVER_SELECTOR);
  for (let i = 0; i < imgs.length; i++) {
    const src = imgs[i].currentSrc || imgs[i].src;
    if (src && src.indexOf('data:') !== 0 && src.indexOf('trackBlank') === -1) return src;
  }
  return '';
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
    const canvas = document.createElement('canvas');
    canvas.width = n;
    canvas.height = n;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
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

function clampNum(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

// 自己的 Image + crossOrigin（amlbg 会读像素，必须是 CORS-clean 的图）；
// 带超时，避免偶发情况下 decode 永远不回来把整条流程卡住。
// 传进来的必须是最终 URL（已经过 coverThumbUrl）。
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

async function updateBackdropCover() {
  if (!backdrop) return;
  const src = backdropCoverSrc();
  if (!src) return;
  const url = coverThumbUrl(src);
  if (url === backdropCoverUrl || url === backdropLoadingUrl) return;
  backdropLoadingUrl = url;
  const run = ++backdropRun;
  try {
    const img = await loadCoverImage(url);
    // 中途又换歌了：丢掉这次结果，避免背景闪回上一首
    if (run !== backdropRun || !backdrop) return;
    backdropCoverUrl = url;
    const stats = artworkStats(img);
    backdropLum = stats.lum;
    backdropChroma = stats.chroma;
    backdrop.setCover(img);
    applyBackdropTuning();
  } catch (e) {
    // 加载失败不记住 URL，下次（换歌 / kick）还能重试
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

function startBackdrop() {
  if (backdrop) return;
  const Ctor = amlbgCtor();
  if (!Ctor) return; // vendor 没加载（理论上不会）
  const host = ensureBackdropHost();
  const canvas = host.querySelector('canvas');
  try {
    backdrop = new Ctor(canvas, {
      autoStart: false,
      parameters: {
        // 用户是插电 + wifi，不看电量和流量，所以这里按"质量优先"给：
        // 全分辨率渲染、30fps；实测 1592×909 下 ≈1.2ms/帧（Iris Xe）
        renderScale: 1,
        framesPerSecond: 30,
        motion: 'auto',
        // 颜色：封面还没到之前先给普通页那套（dark 0.67 / sat 1.15）；
        // 真正的两套参数（普通页 / 全屏）由 applyBackdropTuning() 按封面亮度算
        blackScrim: 0.67,
        saturationScale: 1.15,
        brightness: 1,
        colorGrade: true,
      },
    });
  } catch (e) {
    backdrop = null;
    host.remove();
    return;
  }
  host.classList.add('hush-on');
  backdrop.play();
  updateBackdropCover();
}

function stopBackdrop() {
  backdropRun++;
  cancelBackdropTween();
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
function observerStale(observer, targets, els) {
  return !observer || els.length !== targets.length || !els.every((el, i) => el === targets[i]);
}

function ensureBackdropWatcher() {
  const imgs = Array.prototype.slice.call(document.querySelectorAll(BACKDROP_COVER_SELECTOR));
  if (!observerStale(coverObserver, coverTargets, imgs)) return;
  if (coverObserver) coverObserver.disconnect();
  coverObserver = null;
  coverTargets = imgs;
  if (!imgs.length) return;
  coverObserver = new MutationObserver(() => {
    if (coverTimer) return;
    coverTimer = window.setTimeout(() => {
      coverTimer = 0;
      updateBackdropCover();
    }, 150);
  });
  imgs.forEach((img) => coverObserver.observe(img, { attributes: true, attributeFilter: ['src'] }));
}

// 首屏可能在我们挂好监听前就渲染完了（之后不再有 mutation），
// 启用后再补几次，拿到封面就停。
function kickBackdrop() {
  if (backdropKickTimer) return;
  backdropKickTries = 0;
  const tick = () => {
    backdropKickTimer = 0;
    if (!backdrop || backdropCoverUrl) return;
    if (backdropKickTries++ >= 8) return;
    ensureBackdropWatcher();
    updateBackdropCover();
    backdropKickTimer = window.setTimeout(tick, 1200);
  };
  backdropKickTimer = window.setTimeout(tick, 900);
}


