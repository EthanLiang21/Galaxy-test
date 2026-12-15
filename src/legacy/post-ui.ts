// @ts-nocheck
/* 中文注释：由旧单文件拆分的遗留模块（共享全局作用域，勿单独改名导出）。 */

/* ---------------- 后期：Bloom ---------------- */
let composer = null, renderPass = null;
if (Q.bloom){
  composer = new EffectComposer(renderer);
  renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), Q.bloom.strength, Q.bloom.radius, Q.bloom.threshold));
  composer.addPass(new OutputPass());
}

/* ---------------- 状态与 UI ---------------- */
let simDays = saved.simDays ?? (START_MS - J2000_MS) / 86400000;
let speedDaysPerSec = .2;
let paused = !!saved.paused;
let followObj = null;
let prevTargetPos = new THREE.Vector3();
let rotSlowOn = !!saved.slow;
if (innerWidth <= 760) document.body.classList.add('compact-labels');
addEventListener('resize', () => document.body.classList.toggle('compact-labels', innerWidth <= 760));
let flyMode = false;
const camStateSolar = { pos: new THREE.Vector3(280, 400, 640), tgt: new THREE.Vector3() };
const camStateGalaxy = { pos: new THREE.Vector3(0, 128, 178), tgt: new THREE.Vector3() };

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
renderer.domElement.addEventListener('pointermove', flyLookMove);
renderer.domElement.addEventListener('pointerup', e => {
  flyLookEnd();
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
  panorama: { pos: [280, 400, 640], target: [0, 0, 0] },
  top:      { pos: [0, 1000, 0.01], target: [0, 0, 0] },
  ecliptic: { pos: [0, 12, 980],     target: [0, 0, 0] },
  sun:      { pos: [0, SUN_R * 1.8, SUN_R * 4.4], target: [0, 0, 0] },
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
    focusPlanet(planets.find(p => p.body.key === 'saturn'), new THREE.Vector3(11, 6, 11)); return;  // 土星环外径约 2.27R，11 单位足够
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

/* ---------------- 自由飞行（WASD + 移动端摇杆） ---------------- */
const keys = new Set();
let baseSpeed = 10;
let yaw = 0, pitch = 0, flyLook = null;
const joystick = { active:false, x:0, y:0 };
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

function toggleFly(){
  flyMode = !flyMode;
  $('fly-btn').classList.toggle('active', flyMode);
  $('fly-btn').textContent = flyMode ? '🎮 退出飞行（V）' : '🎮 自由飞行（V）';
  $('fly-hint').classList.toggle('on', flyMode);
  $('joy').classList.toggle('on', flyMode && isTouch);
  if (flyMode){
    controls.enabled = false;
    followObj = null;
    const d = new THREE.Vector3();
    camera.getWorldDirection(d);
    pitch = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1));
    yaw = Math.atan2(-d.x, -d.z);
    showToast('自由飞行已解锁 · WASD 移动 · 拖拽转向' + (isTouch ? ' · 左下摇杆移动' : ''));
  } else {
    controls.enabled = true;
    const d = new THREE.Vector3();
    camera.getWorldDirection(d);
    controls.target.copy(camera.position).addScaledVector(d, 60);
  }
}
$('fly-btn').addEventListener('click', toggleFly);

// 拖拽转向（桌面鼠标 + 移动端右半屏触摸）
function flyLookStart(e){ if (flyMode) flyLook = { x: e.clientX, y: e.clientY }; }
function flyLookMove(e){
  if (!flyMode || !flyLook) return;
  const dx = e.clientX - flyLook.x, dy = e.clientY - flyLook.y;
  flyLook = { x: e.clientX, y: e.clientY };
  yaw -= dx * .0032;
  pitch = THREE.MathUtils.clamp(pitch - dy * .0032, -Math.PI / 2 + .01, Math.PI / 2 - .01);
}
function flyLookEnd(){ flyLook = null; }
renderer.domElement.addEventListener('wheel', e => {
  if (!flyMode) return;
  e.preventDefault();
  baseSpeed = THREE.MathUtils.clamp(baseSpeed * Math.pow(1.15, -Math.sign(e.deltaY)), .5, 400);
  showToast(`飞行速度：${baseSpeed.toFixed(1)} 单位/秒`);
}, { passive:false });

// 摇杆
{
  const joy = $('joy'), thumb = $('joy-thumb');
  let joyId = null;
  const setThumb = (dx, dy) => { thumb.style.left = (34 + dx) + 'px'; thumb.style.top = (34 + dy) + 'px'; };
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
}

function updateFly(dt){
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  const right = new THREE.Vector3().crossVectors(dir, UP).normalize();
  let move = new THREE.Vector3();
  if (keys.has('KeyW') || joystick.y < -.1) move.addScaledVector(dir, keys.has('KeyW') ? 1 : -joystick.y);
  if (keys.has('KeyS') || joystick.y > .1) move.addScaledVector(dir, keys.has('KeyS') ? -1 : -joystick.y);
  if (keys.has('KeyA') || joystick.x < -.1) move.addScaledVector(right, keys.has('KeyA') ? -1 : -joystick.x);
  if (keys.has('KeyD') || joystick.x > .1) move.addScaledVector(right, keys.has('KeyD') ? 1 : joystick.x);
  if (keys.has('Space')) move.y += 1;
  if (keys.has('KeyC')) move.y -= 1;
  if (move.lengthSq() > 0){
    const spd = baseSpeed * (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 3 : 1) * dt;
    camera.position.addScaledVector(move.normalize(), spd);
  }
  camera.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
}

function showToast(msg){
  const t = $('toast');
  t.textContent = msg;
  t.style.opacity = 1;
  clearTimeout(t._tm);
  t._tm = setTimeout(() => t.style.opacity = 0, 2600);
}

