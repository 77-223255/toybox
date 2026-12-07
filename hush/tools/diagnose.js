// Hush — 选择器体检
// 用法：打开 https://music.163.com/st/webplayer，F12 → Console，粘贴运行；输出自动复制。
// 文案与 title 会被插件改名/隐藏，只有代码依赖的选择器才能说明结构是否还在。

(function () {
  'use strict';

  // 与 CSS 里的锚点一一对应：稳定 ID 优先，其余是未被混淆的 class 前缀。
  var SEL = [
    '#recommend', '#choice', '#audio', '#privateFm', '#historyPlaylist',
    '#myAudio', '#community', '#myFavoriteMusic', '#myFavorite',
    '#topArea', '#contentContainer',
    'div[class^="Bar_"]',
    'div[class*="MiniModeIconBar_"]',
    '.searchbox',
    '.first-group',
    '.tab-area',
    '[class*="VinylPageContainer"]',
    '[class*="should-hide-under-vinyl-mode"]',
    '[class*="styledIndexCellCls"]',
    '[class*="StyledSliderContainer"]'
  ];

  function cls(el) {
    return (el.getAttribute('class') || '').replace(/\s+/g, ' ').trim().slice(0, 70);
  }
  function sample(el) {
    var cs = getComputedStyle(el);
    var r = el.getBoundingClientRect();
    var s = 'display=' + cs.display +
      ' rect=' + Math.round(r.width) + 'x' + Math.round(r.height) +
      '@(' + Math.round(r.left) + ',' + Math.round(r.top) + ')' +
      ' visibility=' + cs.visibility +
      ' cv=' + (cs.getPropertyValue('content-visibility') || '-').trim();
    var c = cls(el);
    return s + (c ? ' class=' + JSON.stringify(c) : '');
  }
  function inspect(sel) {
    var list = document.querySelectorAll(sel);
    if (!list.length) return 'MISSING';
    var parts = [];
    for (var i = 0; i < Math.min(list.length, 2); i++) parts.push(sample(list[i]));
    return 'FOUND x' + list.length + '  ' + parts.join(' | ') +
      (list.length > 2 ? '  …' : '');
  }

  var out = [];
  out.push('=== HUSH · SELECTOR CHECK ===');
  out.push('url: ' + location.href);
  out.push('viewport: ' + window.innerWidth + 'x' + window.innerHeight);
  out.push('');
  out.push('--- 选择器 ---');
  SEL.forEach(function (sel) { out.push(sel + '  ' + inspect(sel)); });

  var html = document.documentElement;
  out.push('');
  out.push('--- 状态 ---');
  out.push('html.class : ' + (cls(html) || '(none)'));
  out.push('body.class : ' + (cls(document.body) || '(none)'));
  out.push('currentTheme : ' + JSON.stringify(localStorage.getItem('currentTheme')));
  out.push('--hush-track-color : ' +
    (getComputedStyle(html).getPropertyValue('--hush-track-color').trim() || '(empty)'));

  var text = out.join('\n');
  console.log(text);
  try {
    copy(text);
    console.log('=== 已复制到剪贴板 ===');
  } catch (e) {
    console.log('=== 无法自动复制，请手动复制 ===');
  }
})();
