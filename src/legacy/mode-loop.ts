// @ts-nocheck
/* 中文注释：由旧单文件拆分的遗留模块（共享全局作用域，勿单独改名导出）。 */

/* ---------------- 银河系模式切换 ---------------- */
const modeBtn = $('mode-btn');
modeBtn.addEventListener('click', () => setMode(mode === 'solar' ? 'galaxy' : 'solar'));
let modeFading = false;
// 中文注释：尺度过渡——相机指数拉远（太阳系）/拉近（银河）连续跨尺度，无黑场硬切；
// 中点切换场景时两边都处于远景，视觉上是同一相机持续缩放。
function setMode(m){
  if (m === mode || modeFading) return;
  modeFading = true;
  // 中文注释：过渡开始即隐藏当前场景标签，避免跨尺度拉远时标签残留
  (mode === 'solar' ? solarLabelObjs : galaxyLabelObjs).forEach(o => { o.element.style.display = 'none'; });
  const from = camera.position.clone(), tgt = controls.target.clone();
  const dir = from.clone().sub(tgt).normalize();
  const d0 = from.distanceTo(tgt);
  const t0 = performance.now(), DUR = 1500;
  (function pullOut(now){
    const t = Math.min(1, (now - t0) / DUR), e = t * t * (3 - 2 * t);
    const d = d0 * Math.pow(m === 'galaxy' ? 14 : 5, e);
    camera.position.copy(tgt).addScaledVector(dir, d);
    camera.fov = 50 + e * 14; camera.updateProjectionMatrix();
    if (t < 1) requestAnimationFrame(pullOut);
    else {
      doSetMode(m);
      // 新场景从远景连续推近到目标机位
      const dest = camera.position.clone(), destTgt = controls.target.clone();
      const ddir = dest.clone().sub(destTgt).normalize(), dd = dest.distanceTo(destTgt);
      const start = destTgt.clone().addScaledVector(ddir, dd * 3.2);
      const t1 = performance.now();
      (function pushIn(now2){
        const tt = Math.min(1, (now2 - t1) / DUR), ee = 1 - Math.pow(1 - tt, 3);
        camera.position.lerpVectors(start, dest, ee);
        camera.fov = 64 - ee * 14; camera.updateProjectionMatrix();
        if (tt < 1) requestAnimationFrame(pushIn);
        else { camera.fov = 50; camera.updateProjectionMatrix(); modeFading = false; }
      })(t1);
    }
  })(t0);
}
function doSetMode(m){
  if (m === mode) return;
  // 保存当前相机状态
  const st = mode === 'solar' ? camStateSolar : camStateGalaxy;
  st.pos.copy(camera.position); st.tgt.copy(controls.target);
  mode = m;
  // 标签可见性：直接控制 DOM（不属于当前渲染场景的标签不会被 CSS2DRenderer 自动隐藏）
  solarLabelObjs.forEach(o => { o.visible = m === 'solar'; o.element.style.display = m === 'solar' ? '' : 'none'; });
  galaxyLabelObjs.forEach(o => { o.visible = m === 'galaxy'; o.element.style.display = m === 'galaxy' ? '' : 'none'; });
  deselect();  if (m === 'galaxy'){
    camera.position.copy(camStateGalaxy.pos);
    // 中文注释：竖屏按宽高比拉远机位，保证银盘完整入画不裁切
    if (camera.aspect < 1) camera.position.multiplyScalar(1.32 / Math.sqrt(Math.max(camera.aspect, 0.42))); // 中文注释：竖屏适度拉远，不过小
    controls.target.copy(camStateGalaxy.tgt);
    controls.maxDistance = 700;
    $('view-dock').classList.add('hidden');
    modeBtn.textContent = '☀ 太阳系模式';
    modeBtn.classList.add('galaxy');
    prevTargetPos.copy(controls.target);
  } else {
    camera.position.copy(camStateSolar.pos);
    controls.target.copy(camStateSolar.tgt);
    controls.maxDistance = 1500;
    $('view-dock').classList.remove('hidden');
    modeBtn.textContent = '🌌 银河模式';
    modeBtn.classList.remove('galaxy');
    prevTargetPos.copy(controls.target);
    deselect();
  }
  updateSpeedUI();
}

/* ---------------- 移动端底部堆叠收纳 ---------------- */
const mtbtns = document.querySelectorAll('.mtbtn');
const DRAWER_IDS = ['view-dock', 'info-panel', 'control-bar'];
function closeDrawers(){
  mtbtns.forEach(x => x.classList.remove('active'));
  DRAWER_IDS.forEach(id => document.getElementById(id).classList.remove('open'));
}
const isMobileUI = () => window.innerWidth <= 760;
mtbtns.forEach(b => b.addEventListener('click', () => {
  const wasActive = b.classList.contains('active');
  closeDrawers();
  if (wasActive) return;                       // 再点一次收起
  b.classList.add('active');
  const id = b.dataset.tab === 'dock' ? 'view-dock' : b.dataset.tab === 'info' ? 'info-panel' : 'control-bar';
  if (id === 'info-panel' && infoPanel.classList.contains('hidden')) selectBody(earthObj);   // 无选中时默认展示地球
  document.getElementById(id).classList.add('open');
}));
addEventListener('resize', () => { if (!isMobileUI()) closeDrawers(); });

/* ---------------- 主循环 ---------------- */
const clock = new THREE.Clock();
let hintShown = true;
setTimeout(() => { if (hintShown){ $('hint').style.opacity = 0; hintShown = false; } }, 7000);

const tmpV = new THREE.Vector3();
let shaderTime = 0;   // 太阳系着色器动画时间（秒）
const _anti = new THREE.Vector3(), _pv1 = new THREE.Vector3(), _pv2 = new THREE.Vector3();
let eclipseShown = '';

function updateSolar(dt){
  // 太阳着色器时间（米粒组织流动 / 针状体 / 日冕）
  shaderTime += dt;
  sunUniforms.uTime.value = shaderTime;
  chromoUniforms.uTime.value = shaderTime;
  coronaUniforms.uTime.value = shaderTime;
  // 土星环阴影：更新行星世界坐标（太阳固定在原点）
  if (saturnRingMesh){
    saturnRingMesh.getWorldPosition(saturnRingU.uPlanetPos.value);
  }
  for (const p of planets){
    keplerScenePos(p.body, simDays, tmpV);
    p.sys.position.copy(tmpV);
    p.mesh.rotation.y = TAU * (simDays / rotFactor()) * 24 / Math.abs(p.body.rot) + 1.7;
    if (p.cloudMesh) p.cloudMesh.rotation.y = TAU * (simDays / rotFactor()) / 30 + .5;
    for (const m of p.moons){
      const ma = TAU * simDays / m.period + m.phase;
      m.mesh.position.set(Math.cos(ma) * m.dist, 0, -Math.sin(ma) * m.dist);
      m.mesh.rotation.y = ma + Math.PI;
    }
  }
  // 月球（真实周期 + 潮汐锁定）
  const ma = TAU * simDays / 27.322;
  moonMesh.position.set(Math.cos(ma) * MOON_DIST, 0, -Math.sin(ma) * MOON_DIST);
  moonMesh.rotation.y = ma + Math.PI;
  // 人造卫星（真实周期；GEO 与自转同步悬停）
  for (const s of satRuntime){
    const a = s.geo ? TAU * simDays / rotFactor() : TAU * simDays * 1440 / s.periodMin;
    s.mesh.position.set(Math.cos(a) * s.r, 0, -Math.sin(a) * s.r);
    s.mesh.rotation.y = s.geo ? -a : a * .5;
  }
  // 彗星：开普勒位置 + 彗发/双尾活动度（随日心距伸缩）+ 尾巴背向太阳
  for (const c of cometRuntime){
    keplerScenePos(c.elems, simDays, tmpV);
    c.sys.position.copy(tmpV);
    // 距离压缩的逆运算：r = R⊕·(AU·x)^DIST_P  →  x = (r/R⊕)^(1/DIST_P)/AU
    const rAU = Math.pow(tmpV.length() / R_EARTH, 1 / DIST_P) / AU_IN_RE;
    const act = Math.min(1, Math.pow(2.6 / rAU, 1.6));
    c.coma.material.opacity = .12 + .68 * act;
    c.coma.scale.setScalar(c.comaBase * (0.5 + 1.3 * act));
    c.dust.material.opacity = .1 + .72 * act;
    c.ion.material.opacity = .08 + .58 * act;
    c.dust.scale.set(c.dustLen * (0.12 + .88 * act), c.dustW * (0.5 + .5 * act), 1);
    c.ion.scale.set(c.ionLen * (0.1 + .9 * act), c.ionW * (0.5 + .5 * act), 1);
    if (act > .015){
      _anti.copy(tmpV).normalize();
      _pv1.copy(tmpV).project(camera);
      _pv2.copy(tmpV).addScaledVector(_anti, 8).project(camera);
      if (_pv2.z < 1){
        const ang = Math.atan2(_pv2.y - _pv1.y, (_pv2.x - _pv1.x) * camera.aspect);
        c.dust.material.rotation = ang;
        c.ion.material.rotation = ang;
      }
    }
    c.nucleus.rotation.y += .02;
  }
  // 小行星带差速旋转
  if (beltGroup.visible){
    const ang = beltGroup.userData.angles;
    const inst = beltGroup.children[0];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
    for (let k = 0; k < ang.length; k++){
      const o = ang[k];
      const a = o.a + simDays * o.w;
      p.set(Math.cos(a) * o.r, o.y, Math.sin(a) * o.r);
      e.set(o.a * 3, a * 2, o.a); q.setFromEuler(e); s.setScalar(o.s);
      m.compose(p, q, s);
      inst.setMatrixAt(k, m);
    }
    inst.instanceMatrix.needsUpdate = true;
  }
  // 中文注释：辉光距离自适应——近飞掠时光晕/光条收敛防糊屏，远景保持震撼亮度
  const camDistSun = camera.position.length();
  haloShell.material.uniforms.uBoost.value = THREE.MathUtils.clamp(camDistSun / (SUN_R * 9), 0.5, 1.0);
  streakUniforms.uFade.value = THREE.MathUtils.clamp((camDistSun / SUN_R - 1.6) / 3.2, 0.12, 1);
  coronaUniforms.uDensity.value = THREE.MathUtils.clamp(camDistSun / (SUN_R * 6), 0.7, 1.2);
  for (const m of prominenceMats) m.opacity = 0.3 + 0.24 * (0.5 + 0.5 * Math.sin(shaderTime * 0.7 + m.userData.phase));
  sunMesh.rotation.y = TAU * (simDays / rotFactor()) / 25.4;
  chromoMesh.rotation.y = sunMesh.rotation.y;   // 色球随光球自转（针状体跟随磁场）
  updateEclipseVisuals();
}

function updateEclipseVisuals(){
  // 地球与月球当前位置
  earthObj.sys.getWorldPosition(_e);
  moonMesh.getWorldPosition(_m);
  const md = _m.clone().sub(_e);
  const dist = md.length(); md.normalize();
  const sd = _e.clone().negate().normalize();       // 从地球指向太阳
  const toSun = md.dot(sd) > 0;
  const sep = Math.acos(THREE.MathUtils.clamp(md.dot(sd), -1, 1));
  const banner = $('eclipse-banner');
  // ---- 日食：月球本影扫过地球向阳面 ----
  const solarOn = toSun && sep < SOLAR_T;
  if (solarOn){
    const k = 1 - sep / SOLAR_T;
    const spot = _e.clone().addScaledVector(md, earthObj.radius * 1.03);
    umbraDisc.position.copy(spot);
    umbraDisc.lookAt(spot.clone().add(md));
    umbraDisc.material.opacity = .35 + .55 * k;
    umbraDisc.visible = true;
    penumbraDisc.position.copy(_e.clone().addScaledVector(md, earthObj.radius * 1.02));
    penumbraDisc.lookAt(penumbraDisc.position.clone().add(md));
    penumbraDisc.material.opacity = .4 * k;
    penumbraDisc.visible = true;
    orientCone(solarCone, _m, spot);
    solarCone.visible = true;
  } else { umbraDisc.visible = penumbraDisc.visible = solarCone.visible = false; }
  // ---- 月食：地球阴影笼罩月球（红月） ----
  const lunarOn = !toSun && sep < LUNAR_T;
  if (lunarOn){
    const k = 1 - sep / LUNAR_T;
    const back = md.clone().negate();
    const spot = _m.clone().addScaledVector(back, MOON_R * 1.04);
    lunarDisc.position.copy(spot);
    lunarDisc.lookAt(spot.clone().add(back));
    lunarDisc.material.opacity = .3 + .5 * k;
    lunarDisc.visible = true;
    const antisolar = _e.clone().addScaledVector(sd, -MOON_DIST * 1.1);   // 地球背阳方向延长
    orientCone(lunarCone, _e.clone().addScaledVector(sd, -earthObj.radius), _m);
    lunarCone.visible = true;
  } else { lunarDisc.visible = lunarCone.visible = false; }
  // 横幅
  const state = solarOn ? 'solar' : lunarOn ? 'lunar' : '';
  if (state !== eclipseShown){
    eclipseShown = state;
    if (state === 'solar'){ banner.textContent = '🌑 日食进行中 · 月球本影扫过地球向阳面（阴影大小经视觉放大）'; banner.classList.add('on'); }
    else if (state === 'lunar'){ banner.textContent = '🌕 月食进行中 · 地球阴影笼罩月球（红月）'; banner.classList.add('on'); }
    else banner.classList.remove('on');
  }
}

let galYears = 0;
function updateGalaxy(dt){
  galYears = galDays / GAL_YEAR_DAYS;
  if (bhUniforms) bhUniforms.uTime.value += dt;
  if (bhGroup) bhGroup.userData.accUniforms.uTime.value += dt;
  const a = TAU * galYears;
  // 物理校正：太阳距银心约 2.6 万光年（银盘半径一半），平坦自转曲线 → 角速度恒定（线性推进）
  sunCarrier.position.set(Math.cos(a + SUN_GAL_TH0) * SUN_GAL_R, 0, Math.sin(a + SUN_GAL_TH0) * SUN_GAL_R);
  // 旋臂为密度波结构，图案相对恒星缓慢转动（示意值 0.03）
  galDisc.rotation.y = galYears * .03;
  sunMiniMesh.rotation.y += dt * .3;
}

function animate(){
  requestAnimationFrame(animate);
  const rawDt = clock.getDelta();
  const dt = Math.min(rawDt, .1);
  if (!paused){
    if (mode === 'solar') simDays += speedDaysPerSec * dt;
    else galDays += speedDaysPerSec * GAL_MULT * dt;   // 中文注释：银河纪元独立推进，不污染太阳系日期
  }
  if (mode === 'solar') updateSolar(dt); else updateGalaxy(dt);
  if (flyMode) updateFly(Math.min(rawDt, .25)); // 中文注释：飞行用真实帧间隔，低帧率下速度不缩水
  if (followObj && !flyMode){
    followObj.getWorldPosition(tmpV);
    const delta = tmpV.clone().sub(prevTargetPos);
    camera.position.add(delta);
    controls.target.copy(tmpV);
    prevTargetPos.copy(tmpV);
  } else if (!flyMode){
    prevTargetPos.copy(controls.target);
  }
  controls.update();
  // 日期/纪元显示
  const sd = $('sim-date');
  if (mode === 'solar'){
    sd.firstChild.textContent = fmtDate(J2000_MS + simDays * 86400000);
    sd.lastElementChild.textContent = '模拟日期';
  } else {
    sd.firstChild.textContent = `银河年 ${(galDays / GAL_YEAR_DAYS).toFixed(3)}`;
    sd.lastElementChild.textContent = '银河纪元（J2000 起）';
  }
  // 渲染（Bloom 的场景对象随模式切换）
  // 中文注释：引力透镜——把人马座 A* 世界坐标投影到屏幕，计算阴影屏幕半径
  if (lensPass){
    if (mode === 'galaxy' && bhGroup){
      const bp = new THREE.Vector3(); bhGroup.getWorldPosition(bp);
      const dist = camera.position.distanceTo(bp);
      const proj = bp.clone().project(camera);
      const onScreen = proj.z < 1 && Math.abs(proj.x) < 1.25 && Math.abs(proj.y) < 1.25;
      lensPass.enabled = onScreen && dist < 420;
      if (lensPass.enabled){
        lensPass.uniforms.uCenter.value.set(proj.x * 0.5 + 0.5, proj.y * 0.5 + 0.5);
        lensPass.uniforms.uAspect.value = camera.aspect;
        // 阴影世界半径约1.05单位 → 屏幕UV半径（纵向）
        lensPass.uniforms.uRadius.value =
          (1.05 / Math.max(dist, 2)) / Math.tan(camera.fov * DEG / 2) * 0.5;
        lensPass.uniforms.uStrength.value = THREE.MathUtils.clamp(90 / Math.max(dist, 12), 0.25, 1.0);
      }
    } else lensPass.enabled = false;
  }
  const activeScene = mode === 'solar' ? scene : galaxyScene;
  if (composer){ renderPass.scene = activeScene; composer.render(); }
  else renderer.render(activeScene, camera);
  labelRenderer.render(activeScene, camera);
  // 左下角遥测 HUD：FPS / 相机距离（以地球半径 R⊕=bodyR(1) 为基准）/ 模拟时间（J2000 起天数）
  telFrames++;
  telAcc += dt;
  if (telAcc >= .25){
    const fps = telFrames / telAcc;
    $('tel-fps').textContent = fps.toFixed(0);
    const camD = camera.position.distanceTo(controls.target);
    // 中文注释：遥测读数格式化——距离/时间按当前尺度选单位，避免天文数字
    // 中文注释：读数格式化——按量级选单位（年/万年/亿年/银河年），禁止天文数字裸奔
    const fmtYears = yrs => {
      const a = Math.abs(yrs);
      if (a < 1000) return [yrs.toFixed(1), '年'];
      if (a < 1e8) return [(yrs / 1e4).toFixed(2), '万年'];
      return [(yrs / 1e8).toFixed(3), '亿年'];
    };
    if (mode === 'galaxy'){
      $('tel-dist').textContent = (camD / 2).toFixed(1);           // 银盘半径100单位≈5万光年 → 1单位≈500光年
      document.querySelector('#telemetry .tel-cell .tel-u').textContent = 'kly';
      const gy = galDays / GAL_YEAR_DAYS;
      $('tel-time').textContent = gy.toFixed(3);
      document.querySelectorAll('#telemetry .tel-u')[2].textContent = '银河年';
    } else {
      $('tel-dist').textContent = (camD / bodyR(1)).toFixed(1);
      document.querySelector('#telemetry .tel-cell .tel-u').textContent = 'R⊕';
      const [tv, tu] = fmtYears(simDays / 365.25);
      $('tel-time').textContent = tv;
      document.querySelectorAll('#telemetry .tel-u')[2].textContent = tu;
    }
    telFrames = 0; telAcc = 0;
  }
}

let telFrames = 0, telAcc = 0;

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  labelRenderer.setSize(innerWidth, innerHeight);
  if (composer) composer.setSize(innerWidth, innerHeight);
  updateGalPointScale();
});

/* ---------------- 启动（无加载屏，直接进入场景） ---------------- */
/* 调试/演示钩子（不影响运行）：控制台或自动化脚本可用 */
window.__sim = { setDays: d => { simDays = d; }, camera, cometRuntime, planets,
  goto: (x,y,z,t=0) => { camera.position.set(x,y,z); controls.target.set(t[0] ?? 0, t[1] ?? 0, t[2] ?? 0); },
  setTgt: (x,y,z) => controls.target.set(x,y,z) };
animate();
const hashView = location.hash.match(/view=(\w+)/);
applyPreset(hashView ? hashView[1] : 'panorama'); // 中文注释：首屏统一英雄机位（太阳占屏），移动端已按宽高比拉远
const hashDemo = location.hash.match(/demo=(\w+)/);
if (hashDemo && hashDemo[1] === 'eclipse') setTimeout(eclipseDemo, 400);
if (location.hash.includes('mode=galaxy')) doSetMode('galaxy');

