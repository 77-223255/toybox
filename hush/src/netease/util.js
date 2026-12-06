// Hush — 共享小工具
//
// **必须最先加载**（manifest 里排在 theme.js 之前），只装纯函数和常量：
// 无 DOM 副作用、无状态、不依赖其它文件。这样 theme/ui/backdrop/player/boot
// 之间就不用靠「谁先加载」来约定，同名实现也只有这一份。
//
// 这里不写业务逻辑 —— 业务各自留在自己的模块里。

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

// 观察器的目标列表是否与上次一致（一致 = 不用重建）。
// 全部调用点都写成 `if (observerStale(...)) return;` 之外的反向判断，
// 这里保持「true = 目标变了」这个语义，别再改回去。
function observerStale(observer, targets, els) {
  return (
    !observer ||
    els.length !== targets.length ||
    !els.every((el, i) => el === targets[i])
  );
}

// 网易图床的缩略图改写：thumbnail=40y40 与 param=140y140 两种写法都有。
// **只改本来就带尺寸参数的 URL**，不凭空往 URL 里拼参数：
//   · 带签名的 CDN / 播客外链图拼参数会 404；
//   · 凭空拼的 `?imageView=&thumbnail=` 也无法保证图片响应带 CORS 头，
//     而背景那张图是 crossOrigin 加载的（失败会让背景与进度条颜色一起停住）。
// 拿不到更小的图最多是多下几百 KB，比整条采色链断掉划算。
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

// 存储 key 只写一份：改名字要同时改 popup 与 content script，写两处迟早漏。
const HUSH_KEYS = {
  netease: 'netease-hider-enabled',
  hn: 'hn-hider-enabled',
};

// 读配置的健壮版：扩展刚更新/被禁用时 chrome.storage 可能不存在或报错，
// 回调里 result 也可能是 undefined —— 这两种情况都要回落到默认值，
// 否则 await 永不 resolve，页面停在「深色但没皮肤」的半死状态。
function readHushConfig(key) {
  const fallback = { enabled: true };
  return new Promise((resolve) => {
    try {
      chrome.storage.sync.get(key, (result) => {
        if (chrome.runtime.lastError || !result) return resolve(fallback);
        resolve(result[key] || fallback);
      });
    } catch (e) {
      resolve(fallback);
    }
  });
}
