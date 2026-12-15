// Hush — 共享小工具：必须先加载（manifest 里排在 theme.js 之前）。
// 只装纯函数与常量，无 DOM 副作用 / 状态 / 依赖；同名实现只此一份，不写业务逻辑。

// '#rrggbb' / '#rgb' → 'r, g, b'（给 rgba() 拼透明度用）；解析失败回落到 fallback。
function hexToRgbParts(hex, fallback) {
  const fb = fallback || '250, 45, 72';
  let h = String(hex || '').replace('#', '').trim();
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  if (h.length !== 6 || !isFinite(n)) return fb;
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

function clampNum(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

// true = 观察目标变了。别反转语义：调用点都按这个方向判断。
function observerStale(observer, targets, els) {
  return (
    !observer ||
    els.length !== targets.length ||
    !els.every((el, i) => el === targets[i])
  );
}

// 网易图床缩略图：thumbnail=40y40 与 param=140y140 两种写法都有。
// 只改本来就带尺寸参数的 URL，别凭空拼参数：签名 CDN / 播客外链会 404；
// 凭空拼的 imageView / thumbnail 不保证 CORS，背景图是 crossOrigin 加载的。
const IMG_SIZE_RE = /([?&](?:thumbnail|param)=)(\d+y\d+)/gi;
const NETEASE_IMG_HOST_RE = /(^|\.)(126\.net|127\.net|163\.com|netease\.com)$/i;

function imageThumbUrl(src, size) {
  if (!src || /^(data|blob):/i.test(src) || src.indexOf('#') !== -1) return src;
  let host = '';
  try {
    host = new URL(src, location.href).hostname;
  } catch (e) {
    return src;
  }
  if (!NETEASE_IMG_HOST_RE.test(host)) return src;
  const want = size + 'y' + size;
  // 就地改（thumbnail= 与 param= 同时存在时两个都改，别只改第一个）
  return src.replace(IMG_SIZE_RE, (m, head, cur) => (cur === want ? m : head + want));
}

// 存储 key 只写一份：改名要同步 popup 与 content script。
const HUSH_KEYS = {
  netease: 'netease-hider-enabled',
  hn: 'hn-hider-enabled',
};

// 两套底栏共用的播放 / 暂停按钮选择器（backdrop.js 与 player.js 共用）。
const PLAY_PAUSE_SELECTOR = 'button.play-pause-btn, [id="btn_pc_minibar_play"]';

// localStorage 在沙箱 / 禁用第三方 cookie 时会抛异常：首帧预判与回写都不能因此中断，失败按未写过（null）处理。
function lsSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (e) {
    /* ignore */
  }
}
function lsGet(key) {
  try {
    return localStorage.getItem(key);
  } catch (e) {
    return null;
  }
}

// 扩展更新 / 禁用时 chrome.storage 可能不存在、报错或永不回调：
// 超时也要回落默认值，否则 await 挂住，页面停在「深色但没皮肤」的半死状态。
const HUSH_CONFIG_TIMEOUT_MS = 1000;

function readHushConfig(key) {
  const fallback = { enabled: true };
  return new Promise((resolve) => {
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    // 上下文失效时回调可能根本不来，超时后也要让初始化继续。
    const timer = setTimeout(() => done(fallback), HUSH_CONFIG_TIMEOUT_MS);
    try {
      chrome.storage.sync.get(key, (result) => {
        if (chrome.runtime.lastError || !result) return done(fallback);
        done(result[key] || fallback);
      });
    } catch (e) {
      done(fallback);
    }
  });
}
