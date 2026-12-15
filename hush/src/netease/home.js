// Hush — 首页：内容全藏，只留亮色 mesh 背景（没有封面、没有交互）。
// 背景走单独亮档（applyBackdropTuning / bareCover）；换档点挂在 boot.js 的 syncCover()，轻路径也会走。

let homeTuned = false;

function homePageActive() {
  return !!document.getElementById('page_pc_home');
}

function syncHomeBackdrop() {
  const on = homePageActive();
  if (on === homeTuned) return;
  homeTuned = on;
  if (typeof applyBackdropTuning === 'function') applyBackdropTuning();
}
