// @ts-nocheck
/* 中文注释：由旧单文件拆分的遗留模块（共享全局作用域，勿单独改名导出）。 */

/* ---------------- 后期：Bloom ---------------- */
let composer = null, renderPass = null, lensPass = null;
if (Q.bloom){
  composer = new EffectComposer(renderer);
  renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), Q.bloom.strength, Q.bloom.radius, Q.bloom.threshold));
  // 中文注释：第二层大半径 Bloom——太阳的大尺度辉光翼（PSF 散射），低画质跳过保帧率
  if (Q.key !== 'low')
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), .09, .85, 1.15)); // 中文注释：大半径辉光翼减半，震撼保留、本体不糊
  // 中文注释：引力透镜后期（仅银河模式启用）——屏幕空间弯曲银心周围星光，
  // 独立实现的艺术化近似：偏折角随距黑洞投影中心距离衰减，阴影区压黑。
  lensPass = new THREE.ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uCenter: { value: new THREE.Vector2(0.5, 0.5) },
      uRadius: { value: 0.0 },   // 黑洞阴影的屏幕半径（UV 单位，含宽高比校正）
      uAspect: { value: innerWidth / innerHeight },
      uStrength: { value: 1.0 },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform vec2 uCenter; uniform float uRadius, uAspect, uStrength;
      varying vec2 vUv;
      void main(){
        vec2 d = vUv - uCenter; d.x *= uAspect;
        float r = length(d);
        float rs = max(uRadius, 0.0001);
        // 偏折：近处强、远处按 1/r 衰减（弱场近似的艺术化版本）
        float defl = uStrength * rs * rs / max(r, rs * 0.72);
        vec2 dir = r > 0.0001 ? d / r : vec2(0.0);
        vec2 suv = vUv - vec2(dir.x / uAspect, dir.y) * defl;
        vec3 col = texture2D(tDiffuse, suv).rgb;
        // 事件视界阴影：半径内压黑，边缘留光子环亮边
        float shadow = smoothstep(rs * 0.86, rs * 1.04, r);
        col *= mix(0.0, 1.0, shadow);
        float ring = exp(-pow((r - rs * 1.14) / (rs * 0.16), 2.0));
        col += vec3(1.0, 0.76, 0.48) * ring * 0.85 * uStrength;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  lensPass.enabled = false;
  composer.addPass(lensPass);
  composer.addPass(new OutputPass());
}


/* ---------------- 状态与 UI ---------------- */
let simDays = saved.simDays ?? (START_MS - J2000_MS) / 86400000;
let galDays = 0; // 中文注释：银河纪元独立计时，绝不污染太阳系日期
let speedDaysPerSec = .2;
let paused = !!saved.paused;
let followObj = null;
let prevTargetPos = new THREE.Vector3();
let rotSlowOn = !!saved.slow;
if (innerWidth <= 760) document.body.classList.add('compact-labels');
addEventListener('resize', () => document.body.classList.toggle('compact-labels', innerWidth <= 760));
let flyMode = false;
const camStateSolar = { pos: new THREE.Vector3(170, 120, 340), tgt: new THREE.Vector3() }; // 中文注释：首屏英雄机位，太阳占屏、行星显小
const camStateGalaxy = { pos: new THREE.Vector3(38, 138, 196), tgt: new THREE.Vector3() }; // 中文注释：银河全景机位（斜俯瞰，盘面完整入画）

const $ = id => document.getElementById(id);
const infoPanel = $('info-panel');

function fmtDate(ms){
  const d = new Date(ms);
  return `${d.getUTCFullYear()} 年 ${d.getUTCMonth()+1} 月 ${d.getUTCDate()} 日`;
}
// 流速对数映射：最慢 1 秒/秒（实时，观察人造卫星），最快 4000 天/秒
function sliderToSpeed(v){ return SPD_MIN * Math.pow(SPD_MAX / SPD_MIN, v / 100); }
function speedToSlider(spd){ return Math.max(0, Math.min(100, 100 * Math.log(spd / SPD_MIN) / Math.log(SPD_MAX / SPD_MIN))); }
function updateSpeedUI(){
  const v = +$('speed').value;
  speedDaysPerSec = sliderToSpeed(v);
  let txt;
  if (mode === 'galaxy'){
    txt = (speedDaysPerSec * GAL_MULT / GAL_YEAR_DAYS).toFixed(3) + ' 银河年/秒';
  } else if (speedDaysPerSec * 86400 < 90){
    txt = (speedDaysPerSec * 86400).toFixed(1) + ' 秒/秒（实时档）';
  } else if (speedDaysPerSec < 1){
    txt = (speedDaysPerSec * 1440).toFixed(1) + ' 分/秒';
  } else if (speedDaysPerSec < 400){
    txt = speedDaysPerSec.toFixed(speedDaysPerSec < 10 ? 2 : 1) + ' 天/秒';
  } else {
    txt = (speedDaysPerSec / 365.25).toFixed(2) + ' 年/秒';
  }
  $('speed-val').textContent = txt;
  $('speed').style.setProperty('--fill', v + '%');
}
$('speed').value = saved.speedV ?? 50;   // 新映射下默认约 0.2 天/秒
$('speed').addEventListener('input', updateSpeedUI);
document.querySelectorAll('.chipbtn').forEach(b => b.addEventListener('click', () => {
  $('speed').value = speedToSlider(+b.dataset.spd);
  updateSpeedUI();
}));
updateSpeedUI();

$('play-btn').textContent = paused ? '▶' : '⏸';
$('play-btn').classList.toggle('paused', paused);
$('play-btn').addEventListener('click', togglePause);
function togglePause(){
  paused = !paused;
  $('play-btn').textContent = paused ? '▶' : '⏸';
  $('play-btn').classList.toggle('paused', paused);
}
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.code === 'KeyP'){ togglePause(); return; }
  if (e.code === 'KeyV'){ toggleFly(); return; }
  if (e.code === 'Escape' && flyMode){ toggleFly(); return; }
  if (flyMode){ keys.add(e.code); if (e.code === 'Space') e.preventDefault(); return; }
  if (e.code === 'Space'){ e.preventDefault(); togglePause(); }
});
addEventListener('keyup', e => keys.delete(e.code));

// 画质切换（保存设置后重建）
$('quality').value = qualityKey;
$('quality').addEventListener('change', e => {
  location.hash = 'q=' + e.target.value;
  location.reload();
});

// 显示开关
let orbitsOn = saved.orbits ?? true, labelsOn = saved.labels ?? true,
    beltOn = saved.belt ?? true, satsOn = saved.sats ?? true,
    oortOn = saved.oort ?? true;
let rotFactor = () => rotSlowOn ? 8 : 1;
function applyToggles(){
  orbitLines.visible = orbitsOn;
  moonOrbitLines.forEach(c => c.visible = orbitsOn && satsOn);
  document.querySelectorAll('.p-label').forEach(el => el.style.display = labelsOn ? '' : 'none');
  beltGroup.visible = beltOn;
  oortGroup.visible = oortOn;
  satsRoot.visible = satsOn;
  moonOrbitGroup.visible = satsOn;
  planets.forEach(p => p.moons?.forEach(m => { m.group.visible = satsOn; }));
  $('tg-orbits').checked = orbitsOn; $('tg-labels').checked = labelsOn;
  $('tg-belt').checked = beltOn; $('tg-sats').checked = satsOn;
  $('tg-oort').checked = oortOn; $('tg-slow').checked = rotSlowOn;
}
$('tg-orbits').addEventListener('change', e => { orbitsOn = e.target.checked; applyToggles(); });
$('tg-labels').addEventListener('change', e => { labelsOn = e.target.checked; applyToggles(); });
$('tg-belt').addEventListener('change', e => { beltOn = e.target.checked; applyToggles(); });
$('tg-sats').addEventListener('change', e => { satsOn = e.target.checked; applyToggles(); });
$('tg-oort').addEventListener('change', e => { oortOn = e.target.checked; applyToggles(); });
$('tg-slow').addEventListener('change', e => { rotSlowOn = e.target.checked; saveSettings(); });
applyToggles();

// 信息面板
function showInfo(data, labelEl){
  $('info-name').textContent = data.name.split(' ')[0];
  $('info-tag').textContent = data.tag;
  $('info-data').innerHTML = Object.entries(data.facts).map(([k, v]) =>
    `<div class="data-row"><span class="k">${k}</span><span class="v">${v}</span></div>`).join('');
  $('info-desc').innerHTML = data.desc;
  infoPanel.classList.remove('hidden');
  $('foot-note').classList.remove('on');   // 说明浮层与信息面板互斥，避免叠压
  document.querySelectorAll('.p-label').forEach(el => el.classList.remove('sel'));
  selectedLabelEl = labelEl || null;
  if (selectedLabelEl) selectedLabelEl.classList.add('sel');
}
$('info-close').addEventListener('click', deselect);
// 顶栏 ⓘ：比例与素材说明浮层开关
$('info-toggle').addEventListener('click', () => $('foot-note').classList.toggle('on'));
let selectedLabelEl = null;
function deselect(){
  followObj = null; selectedLabelEl = null;
  controls.minDistance = 1.5;
  infoPanel.classList.add('hidden');
  document.querySelectorAll('.p-label').forEach(el => el.classList.remove('sel'));
}

/* ---------------- 选中与跟随 ---------------- */
function selectBody(ref){
  if (!flyMode) followObj = ref.followObj;
  controls.minDistance = ref.minD || 1.5;
  showInfo(ref.body, ref.labelEl);
  if (ref.isPlanet && ref.body.key !== 'earth') closeDrawers();  // 移动端：点击行星后收起抽屉看场景（地月特写除外）
}
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let downXY = null;
renderer.domElement.addEventListener('pointerdown', e => { downXY = [e.clientX, e.clientY]; flyLookStart(e); });
renderer.domElement.addEventListener('pointercancel', e => flyLookEnd(e));
renderer.domElement.addEventListener('pointermove', flyLookMove);
renderer.domElement.addEventListener('pointerup', e => {
  flyLookEnd(e);
  if (!downXY) return;
  const moved = Math.hypot(e.clientX - downXY[0], e.clientY - downXY[1]);
  downXY = null;
  if (moved > 5) return;
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const pickables = mode === 'solar' ? pickablesSolar : galaxyPickables;
  const extra = mode === 'solar' ? [sunMesh] : [];
  const hits = ray.intersectObjects([...pickables, ...extra], false);
  if (hits.length){
    const m = hits[0].object;
    if (mode === 'solar' && m === sunMesh) selectBody({ followObj: sunGroup, body: SUN_INFO, labelEl: null, minD: SUN_R * 1.15 });
    else selectBody(m.userData.ref);
  }
});

/* ---------------- 视角预设 ---------------- */
/* 视角预设：随统一比例尺度联动（地球轨道 101、冥王星 766、奥尔特云 ~850）。
   太阳特写用 SUN_R 相对定位，确保改比例后仍紧贴光球。 */
const PRESETS = {
  panorama: { pos: [170, 120, 340], target: [0, 0, 0] }, // 中文注释：全景机位拉近——太阳巨物感优先，外行星轨道可滚轮拉远看
  top:      { pos: [0, 1000, 0.01], target: [0, 0, 0] },
  ecliptic: { pos: [0, 12, 980],     target: [0, 0, 0] },
  sun:      { pos: [0, SUN_R * 1.6, SUN_R * 3.6], target: [0, 0, 0] }, // 中文注释：太阳特写贴近光球，日冕/日珥/太阳风入画
  edge:     { pos: [1020, 680, 1450], target: [0, 0, 0] },
};
function focusPlanet(pl, camOff){
  selectBody(pl);
  const p = new THREE.Vector3(); pl.sys.getWorldPosition(p);
  camera.position.copy(p).add(camOff);
  controls.target.copy(p);
  prevTargetPos.copy(p);
}
function applyPreset(key, keepSelect){
  document.querySelectorAll('#view-dock .vbtn').forEach(b => b.classList.toggle('active', b.dataset.view === key && !keepSelect));
  closeDrawers();   // 移动端：选择视角后收起抽屉，露出场景
  if (key === 'earth'){ focusPlanet(earthObj, new THREE.Vector3(MOON_DIST*1.15, MOON_DIST*.58, MOON_DIST*1.15)); return; }  // 视野覆盖月球轨道与 GEO
  if (key === 'sats'){ focusPlanet(earthObj, new THREE.Vector3(GEO_DIST*2.0, GEO_DIST*1.0, GEO_DIST*2.0)); return; }       // 近景看清卫星模型结构
  if (key === 'saturn'){
    focusPlanet(planets.find(p => p.body.key === 'saturn'), new THREE.Vector3(17, 9.5, 17)); return;  // 中文注释：土星变大后特写机位外扩，环系完整入画
  }
  if (key.startsWith('p_')){
    const pl = planets.find(p => p.body.key === key.slice(2));
    if (pl){
      focusPlanet(pl, new THREE.Vector3(Math.max(pl.radius * 3.6, 2.6), Math.max(pl.radius * 1.8, 1.4), Math.max(pl.radius * 3.6, 2.6)));
      return;
    }
  }
  const pr = PRESETS[key];
  camera.position.set(...pr.pos);
  // 中文注释：竖屏全景按宽高比拉远，保证太阳辉光与内行星完整入画
  if (key === 'panorama' && camera.aspect < 1) camera.position.multiplyScalar(1.25 / Math.sqrt(Math.max(camera.aspect, 0.42)));
  controls.target.set(...pr.target);
  if (!keepSelect) deselect();
}
document.querySelectorAll('#view-dock .vbtn[data-view]').forEach(b => b.addEventListener('click', () => applyPreset(b.dataset.view)));

// 行星视角折叠面板
$('planet-fold').addEventListener('click', () => {
  const list = $('planet-list');
  list.classList.toggle('open');
  $('planet-fold').textContent = list.classList.contains('open') ? '🪐 行星视角 ▾' : '🪐 行星视角 ▸';
});

// 日食演示：搜索下一次日食并跳转观看
function eclipseDemo(){
  const t = findNextSolarEclipse();
  if (t == null){ showToast('未找到日食时刻'); return; }
  simDays = t;                                    // 定格在食甚时刻（按播放键继续观看）
  paused = true;
  $('play-btn').textContent = '▶'; $('play-btn').classList.add('paused');
  applyPreset('earth', true);
  camera.position.copy(controls.target).add(new THREE.Vector3(MOON_DIST*.9, MOON_DIST*.48, MOON_DIST*.9));
  showToast(`已跳转到下一次日食（${fmtDate(J2000_MS + t * 86400000)}）· 已暂停定格 · 阴影大小经视觉放大`);
}
$('eclipse-btn').addEventListener('click', eclipseDemo);

/* ================================================================
 * 中文注释：Minecraft 式自由视角（创造模式飞行）
 * PC：WASD 平移 · 空格上升 · Shift 下降 · Q/E 亦可升降 ·
 *     鼠标拖拽环视，点击画布可指针锁定（移动鼠标环视，ESC 释放）·
 *     滚轮调飞行速度 · Ctrl 疾跑。带惯性平滑与防穿模。
 * 移动端：左下虚拟摇杆移动 · 单指拖拽环视 · 双指捏合前进/后退 ·
 *     右侧升/降按钮。两种模式（太阳系/银河）均可进入，速度按尺度适配。
 * 与轨道观察/聚焦模式共存：V 键或右下「自由视角」按钮切换。
 * ================================================================ */
const keys = new Set();
let baseSpeed = 16, flyVel = new THREE.Vector3();
let yaw = 0, pitch = 0;
const joystick = { active:false, x:0, y:0 };
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
let joyLift = 0; // 移动端升降按钮：+1 上升 / -1 下降

function syncFlyUI(){
  $('fly-btn').classList.toggle('active', flyMode);
  $('fly-btn').textContent = flyMode ? '🎮 退出飞行（V）' : '🎮 自由飞行（V）';
  const fab = $('fly-fab');
  fab.classList.toggle('active', flyMode);
  fab.textContent = flyMode ? '🎮 退出自由视角' : '🎮 自由视角';
  $('fly-hint').classList.toggle('on', flyMode);
  $('fly-hint').textContent = isTouch
    ? '自由视角 · 左摇杆移动 · 单指拖拽环视 · 双指捏合进退 · 右侧按钮升降'
    : '自由视角 · WASD 移动 · 空格上升 · Shift 下降 · 拖拽/点击锁定环视 · 滚轮调速 · Ctrl 疾跑 · V 退出';
  $('joy').classList.toggle('on', flyMode && isTouch);
  $('fly-lift').classList.toggle('on', flyMode && isTouch);
}
function toggleFly(){
  flyMode = !flyMode;
  if (flyMode){
    controls.enabled = false;
    followObj = null;
    flyVel.set(0, 0, 0);
    baseSpeed = mode === 'galaxy' ? 26 : 16;
    const d = new THREE.Vector3();
    camera.getWorldDirection(d);
    pitch = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1));
    yaw = Math.atan2(-d.x, -d.z);
    showToast(isTouch ? '自由视角 · 摇杆移动 · 单指环视 · 双指进退'
                      : '自由视角 · WASD 移动 · 空格/Shift 升降 · 点击画布锁定鼠标');
  } else {
    if (document.pointerLockElement) document.exitPointerLock();
    controls.enabled = true;
    const d = new THREE.Vector3();
    camera.getWorldDirection(d);
    const dist = mode === 'galaxy' ? 120 : 60;
    controls.target.copy(camera.position).addScaledVector(d, dist);
    prevTargetPos.copy(controls.target);
  }
  syncFlyUI();
}
$('fly-btn').addEventListener('click', toggleFly);
$('fly-fab').addEventListener('click', toggleFly);

// 环视：指针锁定（桌面）+ 拖拽（通用）+ 双指捏合进退（移动端）
const lookPointers = new Map();
let pinchDist = 0, pinchMove = 0;
function flyLookStart(e){
  if (!flyMode) return;
  lookPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (lookPointers.size === 2){
    const [a, b] = [...lookPointers.values()];
    pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
  }
}
function flyLookMove(e){
  if (!flyMode) return;
  if (document.pointerLockElement === renderer.domElement){
    yaw -= e.movementX * .0022;
    pitch = THREE.MathUtils.clamp(pitch - e.movementY * .0022, -Math.PI / 2 + .01, Math.PI / 2 - .01);
    return;
  }
  const prev = lookPointers.get(e.pointerId);
  if (!prev) return;
  const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
  lookPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (lookPointers.size === 2){
    const [a, b] = [...lookPointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    pinchMove = THREE.MathUtils.clamp((d - pinchDist) * .06, -1, 1);
    pinchDist = d;
    return;
  }
  yaw -= dx * .0034;
  pitch = THREE.MathUtils.clamp(pitch - dy * .0034, -Math.PI / 2 + .01, Math.PI / 2 - .01);
}
function flyLookEnd(e){
  if (e && e.pointerId !== undefined) lookPointers.delete(e.pointerId);
  else lookPointers.clear();
  if (lookPointers.size < 2) pinchMove = 0;
}
// 桌面：自由视角下点击画布进入指针锁定（Minecraft 式环视）
renderer.domElement.addEventListener('click', () => {
  if (flyMode && !isTouch && document.pointerLockElement !== renderer.domElement)
    renderer.domElement.requestPointerLock?.();
});
renderer.domElement.addEventListener('wheel', e => {
  if (!flyMode) return;
  e.preventDefault();
  baseSpeed = THREE.MathUtils.clamp(baseSpeed * Math.pow(1.18, -Math.sign(e.deltaY)), .6, 600);
  showToast(`飞行速度：${baseSpeed.toFixed(1)} 单位/秒`);
}, { passive:false });

// 摇杆（移动端）
{
  const joy = $('joy'), thumb = $('joy-thumb');
  let joyId = null;
  const setThumb = (dx, dy) => { thumb.style.left = (33 + dx) + 'px'; thumb.style.top = (33 + dy) + 'px'; };
  joy.addEventListener('touchstart', e => {
    e.preventDefault();
    joyId = e.changedTouches[0].identifier;
    joystick.active = true;
  }, { passive:false });
  joy.addEventListener('touchmove', e => {
    e.preventDefault();
    for (const t of e.changedTouches){
      if (t.identifier !== joyId) continue;
      const rect = joy.getBoundingClientRect();
      let dx = t.clientX - (rect.left + rect.width / 2);
      let dy = t.clientY - (rect.top + rect.height / 2);
      const len = Math.hypot(dx, dy), max = 40;
      if (len > max){ dx *= max / len; dy *= max / len; }
      setThumb(dx, dy);
      joystick.x = dx / max; joystick.y = dy / max;
    }
  }, { passive:false });
  const joyEnd = e => {
    for (const t of e.changedTouches){
      if (t.identifier !== joyId) continue;
      joyId = null; joystick.active = false; joystick.x = 0; joystick.y = 0;
      setThumb(0, 0);
    }
  };
  joy.addEventListener('touchend', joyEnd);
  joy.addEventListener('touchcancel', joyEnd);
  // 升/降按钮（按住生效）
  const bindLift = (id, v) => {
    const el = $(id);
    const on = e => { e.preventDefault(); joyLift = v; el.classList.add('active'); };
    const off = e => { e.preventDefault(); if (joyLift === v) joyLift = 0; el.classList.remove('active'); };
    el.addEventListener('touchstart', on, { passive:false });
    el.addEventListener('touchend', off, { passive:false });
    el.addEventListener('touchcancel', off, { passive:false });
    el.addEventListener('mousedown', on);
    el.addEventListener('mouseup', off);
    el.addEventListener('mouseleave', off);
  };
  bindLift('fly-up', 1);
  bindLift('fly-down', -1);
}

const _flyDir = new THREE.Vector3(), _flyRight = new THREE.Vector3(), _flyWish = new THREE.Vector3();
function updateFly(dt){
  camera.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
  camera.getWorldDirection(_flyDir);
  _flyRight.crossVectors(_flyDir, UP).normalize();
  _flyWish.set(0, 0, 0);
  const fwd = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) - joystick.y + pinchMove;
  const strafe = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + joystick.x;
  const lift = (keys.has('Space') || keys.has('KeyE') ? 1 : 0)
             - (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyQ') ? 1 : 0)
             + joyLift;
  _flyWish.addScaledVector(_flyDir, THREE.MathUtils.clamp(fwd, -1.4, 1.4));
  _flyWish.addScaledVector(_flyRight, THREE.MathUtils.clamp(strafe, -1.4, 1.4));
  _flyWish.y += THREE.MathUtils.clamp(lift, -1.4, 1.4);
  const sprint = (keys.has('ControlLeft') || keys.has('ControlRight')) ? 3.2 : 1;
  if (_flyWish.lengthSq() > 0) _flyWish.normalize().multiplyScalar(baseSpeed * sprint);
  // 惯性平滑：速度指数趋近目标速度（Minecraft 创造飞行手感）
  flyVel.lerp(_flyWish, 1 - Math.exp(-dt * 7));
  camera.position.addScaledVector(flyVel, dt);
  pinchMove *= Math.exp(-dt * 6);
  // 防穿模：太阳/行星/银心黑洞最小距离推出
  const pushOut = (center, minR) => {
    const d = camera.position.distanceTo(center);
    if (d < minR && d > 0.0001)
      camera.position.copy(center).addScaledVector(
        camera.position.clone().sub(center).normalize(), minR);
  };
  if (mode === 'solar'){
    pushOut(new THREE.Vector3(0, 0, 0), SUN_R * 1.25);
    for (const p of planets){
      const wp = new THREE.Vector3(); p.sys.getWorldPosition(wp);
      pushOut(wp, Math.max(p.radius * 1.6, 1.2));
    }
  } else {
    pushOut(new THREE.Vector3(0, 0, 0), 3.4); // 人马座 A* 阴影外
  }
}

function showToast(msg){
  const t = $('toast');
  t.textContent = msg;
  t.style.opacity = 1;
  clearTimeout(t._tm);
  t._tm = setTimeout(() => t.style.opacity = 0, 2600);
}

