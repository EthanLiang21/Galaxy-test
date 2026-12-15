// @ts-nocheck
/* ================================================================
 * 中文注释：增强层（学习 Solar Atlas 的工程手法，独立实现）
 * 1) 电影化后期氛围：暗角 + 胶片颗粒（CSS 叠加，零 GPU 后处理开销）
 * 2) 动态分辨率：帧率持续低于阈值自动降像素比，回升后恢复
 * 3) 标签避让：次级标签与主标签重叠时自动淡出
 * 4) 深链：?body=earth / ?mode=galaxy / ?view=saturn（刷新保留）
 * ================================================================ */
{
  // ---- 暗角 + 颗粒叠加层（不拦截交互）----
  const fx = document.createElement('div');
  fx.id = 'film-fx';
  fx.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:4;' +
    'background:radial-gradient(ellipse at 50% 46%, transparent 52%, rgba(0,0,5,.42) 100%);';
  document.body.appendChild(fx);
  const grain = document.createElement('canvas');
  grain.width = grain.height = 128;
  const gctx = grain.getContext('2d');
  const img = gctx.createImageData(128, 128);
  for (let i = 0; i < img.data.length; i += 4){
    const v = 118 + Math.random() * 60;
    img.data[i] = img.data[i+1] = img.data[i+2] = v; img.data[i+3] = 14;
  }
  gctx.putImageData(img, 0, 0);
  const grainEl = document.createElement('div');
  grainEl.style.cssText = 'position:fixed;inset:-64px;pointer-events:none;z-index:4;opacity:.5;' +
    `background-image:url(${grain.toDataURL()});animation:grainShift 1.1s steps(4) infinite;`;
  const style = document.createElement('style');
  style.textContent = '@keyframes grainShift{0%{transform:translate(0,0)}25%{transform:translate(-22px,14px)}50%{transform:translate(16px,-18px)}75%{transform:translate(-12px,-8px)}100%{transform:translate(0,0)}}';
  document.head.append(style, grainEl);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) grainEl.style.animation = 'none';

  // ---- 动态分辨率：以画质档像素比为上限，低帧率逐级下调 ----
  const baseDpr = renderer.getPixelRatio();
  let dprStep = 0, lowStreak = 0, highStreak = 0;
  setInterval(() => {
    const fps = parseFloat($('tel-fps').textContent) || 60;
    if (fps < 34 && dprStep < 3){ if (++lowStreak >= 3){ dprStep++; lowStreak = 0; applyDpr(); } }
    else lowStreak = 0;
    if (fps > 55 && dprStep > 0){ if (++highStreak >= 6){ dprStep--; highStreak = 0; applyDpr(); } }
    else highStreak = 0;
    function applyDpr(){
      const d = Math.max(0.6, baseDpr * Math.pow(0.78, dprStep));
      renderer.setPixelRatio(d);
      if (composer) composer.setPixelRatio(d);
      renderer.setSize(innerWidth, innerHeight);
      if (composer) composer.setSize(innerWidth, innerHeight);
    }
  }, 1000);

  // ---- 标签避让：每 600ms 检查次级标签与主标签重叠 ----
  setInterval(() => {
    if (mode !== 'solar') return;
    const mains = [...document.querySelectorAll('.p-label:not(.sm)')].filter(e => e.offsetParent !== null);
    const rects = mains.map(e => e.getBoundingClientRect());
    document.querySelectorAll('.p-label.sm').forEach(el => {
      if (el.style.display === 'none') return;
      const r = el.getBoundingClientRect();
      const hit = rects.some(m => Math.abs(m.left - r.left) < 74 && Math.abs(m.top - r.top) < 22);
      el.style.opacity = hit ? '0' : '';
    });
  }, 600);

  // ---- 深链：?body= / ?mode= / ?view=（与 hash 兼容）----
  const qs = new URLSearchParams(location.search);
  const bodyKey = qs.get('body');
  if (bodyKey){
    const target = planets.find(p => p.body.key === bodyKey);
    if (target) setTimeout(() => { // 中文注释：深链直达天体近景
      selectBody(target);
      const p = new THREE.Vector3(); target.sys.getWorldPosition(p);
      camera.position.copy(p).add(new THREE.Vector3(target.radius * 9, target.radius * 4.5, target.radius * 12));
      controls.target.copy(p); prevTargetPos.copy(p);
    }, 600);
  }
  if (qs.get('mode') === 'galaxy' && mode !== 'galaxy') setTimeout(() => doSetMode('galaxy'), 100);
  const viewKey = qs.get('view');
  if (viewKey) setTimeout(() => applyPreset(viewKey), 100);
}
