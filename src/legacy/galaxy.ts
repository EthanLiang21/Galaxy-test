// @ts-nocheck
/* ================================================================
 * 中文注释：银河系模式（2026-12-15 重做）
 * 形态口径：棒旋星系——中央棒（长约 2.7 万光年）+ 核球 + 四条旋臂
 * （盾牌-半人马臂、矩尺臂为内臂；人马臂、英仙臂为外臂）+ 猎户支臂；
 * 旋臂为对数螺旋密度波，螺距角约 12.5°；银盘半径约 5 万光年，
 * 太阳距银心约 2.6 万光年（SUN_GAL_R=52，盘半径=100 单位）。
 * 星点全部用圆形柔边精灵着色（径向衰减），禁止方形点。
 * 银心：人马座 A* 超大质量黑洞（约 430 万 M☉，吸积极弱）。
 * 银河尺度下太阳系真实比例不可见：只保留光点标记+引线标签，
 * 八大行星与轨道不在银河场景中出现。
 * ================================================================ */
const galaxyRoot = new THREE.Group();
galaxyScene.add(galaxyRoot);
const galaxyPickables = [];
let galDisc, sunCarrier, sunMiniMesh;

// 中文注释：柔边星点着色器——圆形径向衰减 + 距离尺寸衰减，可改 uScale 控制星点大小
const GAL_POINT_VERT = `
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aAlpha;
  varying vec3 vColor;
  varying float vAlpha;
  uniform float uScale;
  void main(){
    vColor = aColor; vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * uScale / max(1.0, -mv.z), 1.0, 64.0);
    gl_Position = projectionMatrix * mv;
  }`;
const GAL_POINT_FRAG = `
  varying vec3 vColor;
  varying float vAlpha;
  void main(){
    vec2 uv = gl_PointCoord - 0.5;
    float d2 = dot(uv, uv) * 4.0;
    float fall = exp(-d2 * 3.2) * smoothstep(1.0, 0.72, d2);
    gl_FragColor = vec4(vColor, vAlpha * fall);
  }`;
function galPoints(pos, col, size, alpha, blending){
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  g.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  const m = new THREE.ShaderMaterial({
    vertexShader: GAL_POINT_VERT, fragmentShader: GAL_POINT_FRAG,
    uniforms: { uScale: { value: 260.0 } },
    transparent: true, depthWrite: false, blending: blending || THREE.AdditiveBlending,
  });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  return p;
}

{
  const rng = makeRng(20261215);
  const gauss = () => (rng() + rng() + rng() + rng() - 2) * 0.72; // 近似高斯，σ≈0.42
  const DISC_R = 100;                       // 银盘半径（单位）≈ 5 万光年
  const PITCH = 12.5 * DEG;                 // 旋臂螺距角
  const armTan = Math.tan(PITCH) * 2.05; // 中文注释：视觉螺距放宽，避免旋臂缠绕成同心环（形态示意口径）
  // 四条旋臂：起始方位角 + 权重（两条主臂更亮更宽）
  const ARMS = [
    { th0: 0.35, w: 1.00, name: '盾牌-半人马臂' },
    { th0: 0.35 + Math.PI, w: 1.00, name: '英仙臂' },
    { th0: 0.35 + Math.PI * 0.52, w: 0.62, name: '人马臂' },
    { th0: 0.35 + Math.PI * 1.52, w: 0.62, name: '矩尺臂' },
  ];
  const armTheta = (arm, r) => arm.th0 + Math.log(Math.max(r, 6) / 14) / armTan;

  // ---------- 主星点云：核球/中央棒/旋臂盘/薄厚盘/银晕 ----------
  const N = Math.round(26000 * (Q.key === 'low' ? 0.45 : Q.key === 'ultra' ? 1.7 : 1.0));
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const siz = new Float32Array(N), alp = new Float32Array(N);
  for (let k = 0; k < N; k++){
    const kind = rng();
    let x, y, z, c, s, a;
    if (kind < 0.16){
      // 核球：老恒星，密度向外陡降，扁球（轴比约 0.6）
      const rr = Math.pow(rng(), 2.4) * 17 + Math.abs(gauss()) * 2.2;
      const th = rng() * TAU, ph = Math.acos(rng() * 2 - 1);
      x = rr * Math.sin(ph) * Math.cos(th); z = rr * Math.sin(ph) * Math.sin(th);
      y = rr * Math.cos(ph) * 0.58;
      c = [1.0, 0.76, 0.48]; s = 1.5 + rng() * 1.6; a = 0.34 + rng() * 0.36; // 中文注释：核球降亮保层次
    } else if (kind < 0.27){
      // 中央棒：长约 27 单位（≈1.35 万光年半长），与旋臂起始角衔接
      const bx = (rng() * 2 - 1);
      const along = Math.sign(bx) * Math.pow(Math.abs(bx), 0.72) * 24;
      const ang = ARMS[0].th0 + 0.5; // 棒长轴方位（可改）
      const px = along, pz = gauss() * (3.4 - Math.abs(bx) * 1.2);
      x = px * Math.cos(ang) - pz * Math.sin(ang);
      z = px * Math.sin(ang) + pz * Math.cos(ang);
      y = gauss() * 2.0;
      c = [1.0, 0.74, 0.44]; s = 1.4 + rng() * 1.5; a = 0.32 + rng() * 0.36;
    } else if (kind < 0.94){
      // 旋臂盘：指数盘密度 + 密度波臂包络；臂间也有弥散盘星
      const arm = ARMS[Math.floor(rng() * 4)];
      const inArm = rng() < 0.68; // 中文注释：臂间弥散盘星占比提高，盘面更充实
      const r = 9 + Math.pow(rng(), 0.58) * (DISC_R - 9) * (0.55 + arm.w * 0.45);
      let th = armTheta(arm, r);
      if (inArm){
        const armWidth = (2.6 + r * 0.045) / Math.max(r, 10); // 臂宽随半径张开（角宽）
        th += gauss() * armWidth * 1.05; // 中文注释：旋臂加宽成带而非细线
      } else {
        th += (rng() - 0.5) * 1.5; // 臂间弥散
      }
      const rr = r + gauss() * 1.6;
      x = Math.cos(th) * rr; z = Math.sin(th) * rr;
      const scaleH = 1.1 + rr * 0.016;                    // 薄盘标高随半径外张
      y = gauss() * scaleH * (rng() < 0.12 ? 2.6 : 1.0);  // 少量厚盘星
      const young = rng();
      if (inArm && young < 0.035){ c = [1.0, 0.42, 0.58]; s = 2.6 + rng() * 2.4; a = 0.75; }        // HII 区粉红（克制）
      else if (inArm && young < 0.5){ c = [0.66, 0.76, 1.0]; s = 1.3 + rng() * 1.7; a = 0.55 + rng() * 0.45; } // 年轻蓝白星
      else if (young < 0.72){ c = [1.0, 0.90, 0.72]; s = 1.1 + rng() * 1.3; a = 0.4 + rng() * 0.45; }          // 中年黄白星
      else { c = [1.0, 0.74, 0.52]; s = 1.2 + rng() * 1.4; a = 0.38 + rng() * 0.4; }                            // 老红巨星
      if (!inArm) a *= 0.55;
      a *= Math.max(0.25, 1.15 - rr / (DISC_R * 1.25)); // 外盘渐暗
    } else {
      // 银晕：稀疏球状分布 + 球状星团式亮点
      const rr = 24 + Math.pow(rng(), 0.7) * 95;
      const th = rng() * TAU, ph = Math.acos(rng() * 2 - 1);
      x = rr * Math.sin(ph) * Math.cos(th); z = rr * Math.sin(ph) * Math.sin(th);
      y = rr * Math.cos(ph) * 0.85;
      c = [1.0, 0.86, 0.64]; s = rng() < 0.06 ? 3.2 : 1.2 + rng(); a = 0.3 + rng() * 0.4;
    }
    pos[k*3] = x; pos[k*3+1] = y; pos[k*3+2] = z;
    const b = 0.45 + rng() * 0.75;
    col[k*3] = c[0] * b; col[k*3+1] = c[1] * b; col[k*3+2] = c[2] * b;
    siz[k] = s; alp[k] = a;
  }
  galDisc = new THREE.Group();
  const stars = galPoints(pos, col, siz, alp);
  stars.renderOrder = 2;
  galDisc.add(stars);

  // ---------- 尘埃带：沿旋臂内缘的暗色柔边点，遮挡星光成暗纹 ----------
  const ND = Math.round(N * 0.34);
  const dp = new Float32Array(ND * 3), dc = new Float32Array(ND * 3);
  const ds = new Float32Array(ND), da = new Float32Array(ND);
  for (let k = 0; k < ND; k++){
    const arm = ARMS[Math.floor(rng() * 4)];
    const r = 13 + Math.pow(rng(), 0.62) * 80;
    const th = armTheta(arm, r) - (2.0 / Math.max(r, 12)) + gauss() * 0.05; // 内缘偏移
    dp[k*3] = Math.cos(th) * r; dp[k*3+1] = gauss() * 0.9; dp[k*3+2] = Math.sin(th) * r;
    dc[k*3] = 0.012; dc[k*3+1] = 0.016; dc[k*3+2] = 0.028;
    ds[k] = 4.5 + rng() * 5.5; da[k] = 0.08 + rng() * 0.12; // 中文注释：尘埃减淡，避免形成假暗环
  }
  const dust = galPoints(dp, dc, ds, da, THREE.NormalBlending);
  dust.renderOrder = 3;
  galDisc.add(dust);

  // ---------- 星云辉光层：沿臂的极淡粉/蓝辉光，营造摄影感弥散光 ----------
  const nebTexPink = glowTexture('rgba(255,150,180,.55)', 'rgba(190,80,120,.16)');
  const nebTexBlue = glowTexture('rgba(150,180,255,.5)', 'rgba(80,110,200,.14)');
  for (let k = 0; k < 46; k++){
    const arm = ARMS[Math.floor(rng() * 4)];
    const r = 20 + rng() * 68;
    const th = armTheta(arm, r) + gauss() * 0.05;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: rng() < 0.45 ? nebTexPink : nebTexBlue,
      blending: THREE.AdditiveBlending, depthWrite: false,
      opacity: 0.07 + rng() * 0.09, rotation: rng() * TAU }));
    sp.position.set(Math.cos(th) * r, gauss() * 1.2, Math.sin(th) * r);
    sp.scale.setScalar(13 + rng() * 20);
    sp.renderOrder = 1;
    galDisc.add(sp);
  }
  galaxyScene.add(galDisc);

  // ---------- 核球辉光（克制）+ 中央棒辉光 ----------
  const bulge = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture('rgba(255,232,196,.85)', 'rgba(205,150,88,.26)'),
    blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5 }));
  bulge.scale.set(44, 29, 1); // 中文注释：核球辉光收敛防过曝
  bulge.renderOrder = 1;
  galaxyScene.add(bulge);

  // ---------- 人马座 A*：纯黑阴影 + 光子环 + 弱吸积盘 ----------
  const bhGroup = new THREE.Group();
  const bhShadow = new THREE.Mesh(new THREE.SphereGeometry(0.85, 32, 32),
    new THREE.MeshBasicMaterial({ color: 0x000000 }));
  bhGroup.add(bhShadow);
  const photonRing = new THREE.Mesh(new THREE.TorusGeometry(1.28, 0.055, 12, 96),
    new THREE.MeshBasicMaterial({ color: 0xffc98a, transparent: true, opacity: 0.95 }));
  bhGroup.add(photonRing);
  // 吸积盘：环面渐变（内热外冷），Sgr A* 吸积极弱 → 亮度克制、无喷流
  const accGeo = new THREE.RingGeometry(1.45, 4.6, 96, 1);
  {
    const p = accGeo.attributes.position, cols = [];
    const inner = new THREE.Color(0xffd9a3), outer = new THREE.Color(0x8a4a22), tmp = new THREE.Color();
    for (let i = 0; i < p.count; i++){
      const d = Math.hypot(p.getX(i), p.getY(i));
      tmp.copy(inner).lerp(outer, Math.min(1, (d - 1.45) / 3.15));
      cols.push(tmp.r, tmp.g, tmp.b);
    }
    accGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  }
  const accDisc = new THREE.Mesh(accGeo, new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.5,
    side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  accDisc.rotation.x = Math.PI / 2 - 0.42; // 吸积盘倾角（示意）
  bhGroup.add(accDisc);
  const bhGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture('rgba(255,214,160,.8)', 'rgba(220,130,70,.22)'),
    blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8 }));
  bhGlow.scale.setScalar(9);
  bhGroup.add(bhGlow);
  bhShadow.userData.ref = { body: {
      key: 'sgra', name: '人马座 A* Sagittarius A*', tag: '银河系中心超大质量黑洞',
      facts: { '质量': '约 430 万倍太阳质量', '史瓦西半径': '约 1,270 万 km（0.085 AU）',
               '距太阳': '约 2.6 万光年', '吸积状态': '极弱（辐射效率极低，无相对论性喷流）',
               '成像': '2022 年事件视界望远镜（EHT）公布影像' },
      desc: '银河系中心是一颗<b>超大质量黑洞——人马座 A*</b>，质量约 <b>430 万倍太阳质量</b>。恒星 S2 以 16 年周期绕它运行，近日点速度达光速的 2.5%，其轨道是黑洞存在的直接动力学证据。与 M87* 不同，人马座 A* 的吸积<b>极其微弱</b>，没有明亮的相对论性喷流，画面中的吸积辉光已按此克制呈现；黑洞本体不发光，所见为事件视界阴影与光子环。' },
    followObj: bhGroup, isGal: true, minD: 4 };
  galaxyPickables.push(bhShadow);
  galaxyScene.add(bhGroup);
  const cLbl = new CSS2DObject(makeLabelEl('人马座 A* · 超大质量黑洞', true));
  cLbl.position.set(0, 6.5, 0);
  galaxyScene.add(cLbl);
  galaxyLabelObjs.push(cLbl);

  // ---------- 太阳标记：银河尺度下太阳系不可见，只留光点+引线标签 ----------
  sunCarrier = new THREE.Group();
  sunCarrier.position.set(Math.cos(SUN_GAL_TH0) * SUN_GAL_R, 0, Math.sin(SUN_GAL_TH0) * SUN_GAL_R);
  sunMiniMesh = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xfff3d0 }));
  const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture('rgba(255,246,220,1)', 'rgba(255,190,95,.45)'),
    blending: THREE.AdditiveBlending, depthWrite: false }));
  sunGlow.scale.setScalar(7.5);
  // 定位环：细线圆环标记太阳位置（观测站式标注）
  const ringPts = [];
  for (let k = 0; k <= 64; k++){ const a = TAU * k / 64; ringPts.push(new THREE.Vector3(Math.cos(a) * 2.6, 0, Math.sin(a) * 2.6)); }
  const locRing = new THREE.Line(new THREE.BufferGeometry().setFromPoints(ringPts),
    new THREE.LineBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.65 }));
  locRing.rotation.x = Math.PI / 2.6;
  // 引线：从光点斜向上连到标签
  const leader = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(3.2, 5.2, 0)]),
    new THREE.LineBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.5 }));
  sunCarrier.add(sunMiniMesh, sunGlow, locRing, leader);
  const sunLbl = new CSS2DObject(makeLabelEl('太阳 · 猎户支臂 · 距银心约 2.6 万光年', true));
  sunLbl.position.set(3.2, 6.4, 0);
  sunCarrier.add(sunLbl);
  galaxyLabelObjs.push(sunLbl);
  sunMiniMesh.userData.ref = { body: GALAXY_INFO, followObj: sunCarrier, labelEl: sunLbl.element, isGal: true, minD: 5 };
  galaxyPickables.push(sunMiniMesh);
  galaxyScene.add(sunCarrier);

  // ---------- 太阳绕银心轨道圈 + 距离参考环 ----------
  const mkCircle = (r, color, opacity, dashed) => {
    const pts = [];
    for (let k = 0; k <= 160; k++){ const a = TAU * k / 160; pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)); }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),
      dashed ? new THREE.LineDashedMaterial({ color, transparent: true, opacity, dashSize: 3.2, gapSize: 2.4 })
             : new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
    if (dashed) line.computeLineDistances();
    return line;
  };
  galaxyScene.add(mkCircle(SUN_GAL_R, 0xffd9a0, 0.30, true));
  [20, 40, 60, 80].forEach(r => galaxyScene.add(mkCircle(r, 0x5f7fb8, 0.10, false))); // 1/2/3/4 万光年参考环
  const orbitLbl = new CSS2DObject(makeLabelEl('太阳轨道 · 约 230 km/s · 周期约 2.3 亿年', true));
  orbitLbl.position.set(Math.cos(SUN_GAL_TH0 + 2.4) * SUN_GAL_R, 4, Math.sin(SUN_GAL_TH0 + 2.4) * SUN_GAL_R);
  galaxyScene.add(orbitLbl);
  galaxyLabelObjs.push(orbitLbl);

  // ---------- 旋臂标签 ----------
  ARMS.forEach(arm => {
    const r = 74, th = armTheta(arm, r);
    const lbl = new CSS2DObject(makeLabelEl(arm.name, true));
    lbl.position.set(Math.cos(th) * r, 3.5, Math.sin(th) * r);
    galaxyScene.add(lbl);
    galaxyLabelObjs.push(lbl);
  });
  const orionLbl = new CSS2DObject(makeLabelEl('猎户支臂', true));
  orionLbl.position.set(Math.cos(SUN_GAL_TH0 - 0.55) * (SUN_GAL_R + 9), 3.5, Math.sin(SUN_GAL_TH0 - 0.55) * (SUN_GAL_R + 9));
  galaxyScene.add(orionLbl);
  galaxyLabelObjs.push(orionLbl);
}
