// @ts-nocheck
/* ================================================================
 * 中文注释：银河系全景 v3（2026-12-15 再次重做）
 * 形态口径（参考 NASA/JPL 银河系结构概念图）：
 *  - 棒旋星系：中央棒长约 2.7 万光年 + 核球；四条旋臂（盾牌-半人马、
 *    英仙为两条主臂，人马、矩尺为次臂），螺距角约 13°；
 *  - 旋臂是密度波：恒星盘面连续分布，旋臂处密度/亮度增强，
 *    不是几条孤立细环；尘埃带位于旋臂内缘，HII 区沿臂分布；
 *  - 银盘直径约 10 万光年（半径=100 单位，1 单位≈500 光年），
 *    太阳距银心约 2.6 万光年（SUN_GAL_R=52），位于猎户支臂；
 *  - 太阳系直径（至奥尔特云外缘）约 2 光年，与银河直径比约 1:50000，
 *    在银河全景中真实比例完全不可见——只保留光点标记+引线标签，
 *    八大行星与轨道绝不出现在银河场景（与太阳系为两个独立场景）；
 *  - 银心：人马座 A* 超大质量黑洞（约 430 万 M☉，吸积极弱、无喷流）：
 *    纯黑阴影 + 光子环 + 弱吸积盘（多普勒增亮）+ 屏幕空间引力透镜。
 * 星点全部圆形柔边精灵（径向高斯衰减），任何画质/距离禁止方形点。
 * ================================================================ */
const galaxyRoot = new THREE.Group();
galaxyScene.add(galaxyRoot);
const galaxyPickables = [];
let galDisc, sunCarrier, sunMiniMesh, bhGroup, bhUniforms, galPointMats = [];

// 中文注释：柔边星点着色器——世界尺寸星点，像素尺寸随距离/视口正确衰减
const GAL_POINT_VERT = `
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aAlpha;
  varying vec3 vColor;
  varying float vAlpha;
  uniform float uPixelScale;
  void main(){
    vColor = aColor; vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float px = aSize * uPixelScale / max(1.0, -mv.z);
    gl_PointSize = clamp(px, 1.0, 26.0);
    vAlpha *= smoothstep(3.0, 24.0, -mv.z); // 中文注释：贴近相机时淡出，避免巨型光斑糊屏
    gl_Position = projectionMatrix * mv;
  }`;
const GAL_POINT_FRAG = `
  varying vec3 vColor;
  varying float vAlpha;
  void main(){
    vec2 uv = gl_PointCoord - 0.5;
    float d2 = dot(uv, uv) * 4.0;
    if (d2 > 1.0) discard;
    float fall = exp(-d2 * 4.5);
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
    uniforms: { uPixelScale: { value: 900.0 } },
    transparent: true, depthWrite: false, blending: blending || THREE.AdditiveBlending,
  });
  galPointMats.push(m);
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  return p;
}
// 中文注释：星点像素比例随视口高度/像素比更新（resize 时由主循环调用）
function updateGalPointScale(){
  const s = (innerHeight * renderer.getPixelRatio()) * 0.5 / Math.tan(camera.fov * DEG / 2);
  galPointMats.forEach(m => m.uniforms.uPixelScale.value = s);
}

{
  const rng = makeRng(20261215);
  const gauss = () => (rng() + rng() + rng() + rng() - 2) * 0.72;
  const DISC_R = 100;
  const PITCH_TAN = Math.tan(13 * DEG);
  const BAR_ANG = 0.85; // 中央棒长轴方位（可改）
  const ARMS = [
    { th0: BAR_ANG,            w: 1.00, name: '盾牌-半人马臂' },
    { th0: BAR_ANG + Math.PI,  w: 1.00, name: '英仙臂' },
    { th0: BAR_ANG + 1.85,     w: 0.55, name: '人马臂' },
    { th0: BAR_ANG + 1.85 + Math.PI, w: 0.55, name: '矩尺臂' },
  ];
  const armTheta = (arm, r) => arm.th0 + Math.log(Math.max(r, 10) / 16) / PITCH_TAN;
  const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
  // 密度波包络：给定半径与方位，返回旋臂增强因子 0..1（臂宽随半径张开）
  function armBoost(r, th){
    if (r < 12) return 0;
    let best = 0;
    for (const arm of ARMS){
      const d = angDiff(th, armTheta(arm, r)) * r; // 弧长距离（单位）
      const width = 4.6 + r * 0.075;
      const g = Math.exp(-(d * d) / (2 * width * width)) * arm.w;
      if (g > best) best = g;
    }
    return best;
  }

  // ---------- 主星点云 ----------
  const N = Math.round((Q.key === 'low' ? 34000 : Q.key === 'ultra' ? 135000 : 82000));
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const siz = new Float32Array(N), alp = new Float32Array(N);
  for (let k = 0; k < N; k++){
    const kind = rng();
    let x, y, z, c, s, a;
    if (kind < 0.15){
      // 核球：老恒星，密度陡降，扁球轴比约 0.6
      const rr = Math.pow(rng(), 2.6) * 15 + Math.abs(gauss()) * 1.8;
      const th = rng() * TAU, ph = Math.acos(rng() * 2 - 1);
      x = rr * Math.sin(ph) * Math.cos(th); z = rr * Math.sin(ph) * Math.sin(th);
      y = rr * Math.cos(ph) * 0.58;
      c = [1.0, 0.78, 0.52]; s = 0.30 + rng() * 0.42; a = 0.26 + rng() * 0.30;
    } else if (kind < 0.26){
      // 中央棒：长半轴约 24 单位（≈1.2 万光年），花生状微隆起
      const bx = rng() * 2 - 1;
      const along = Math.sign(bx) * Math.pow(Math.abs(bx), 0.78) * 24;
      const px = along, pz = gauss() * (3.0 - Math.abs(bx) * 1.1);
      x = px * Math.cos(BAR_ANG) - pz * Math.sin(BAR_ANG);
      z = px * Math.sin(BAR_ANG) + pz * Math.cos(BAR_ANG);
      y = gauss() * (1.5 + Math.abs(bx) * 1.1);
      c = [1.0, 0.76, 0.47]; s = 0.28 + rng() * 0.42; a = 0.26 + rng() * 0.32;
    } else if (kind < 0.965){
      // 恒星盘：指数盘连续分布 + 密度波旋臂增强（拒绝采样让臂区更密）
      let r, th, boost, tries = 0;
      do {
        r = 7 + (-Math.log(1 - rng() * 0.965)) * 27; // 指数盘标长约 27 单位
        if (r > 108) r = 108 - rng() * 8;
        th = rng() * TAU;
        boost = armBoost(r, th);
        tries++;
      } while (tries < 4 && rng() > 0.52 + boost * 0.72);
      const rr = r + gauss() * 0.8;
      x = Math.cos(th) * rr; z = Math.sin(th) * rr;
      const scaleH = 0.85 + rr * 0.014;
      y = gauss() * scaleH * (rng() < 0.10 ? 2.8 : 1.0); // 薄盘为主 + 少量厚盘
      const young = rng();
      if (boost > 0.55 && young < 0.045){ c = [1.0, 0.45, 0.60]; s = 0.55 + rng() * 0.7; a = 0.85; } // HII 区
      else if (boost > 0.4 && young < 0.55){ c = [0.55, 0.70, 1.0]; s = 0.30 + rng() * 0.5; a = 0.65 + rng() * 0.35; } // 年轻蓝白星
      else if (young < 0.75){ c = [1.0, 0.88, 0.66]; s = 0.26 + rng() * 0.42; a = 0.5 + rng() * 0.45; }
      else { c = [1.0, 0.75, 0.54]; s = 0.28 + rng() * 0.45; a = 0.45 + rng() * 0.45; }
      a *= 0.44 + boost * 0.58;                       // 臂区更亮，臂间弥散但存在
      a *= Math.max(0.18, 1.12 - rr / 118);           // 外盘渐暗
      s *= 0.8 + boost * 0.55;
    } else {
      // 银晕：稀疏球状 + 球状星团亮点
      const rr = 22 + Math.pow(rng(), 0.7) * 100;
      const th = rng() * TAU, ph = Math.acos(rng() * 2 - 1);
      x = rr * Math.sin(ph) * Math.cos(th); z = rr * Math.sin(ph) * Math.sin(th);
      y = rr * Math.cos(ph) * 0.85;
      c = [1.0, 0.87, 0.66]; s = rng() < 0.05 ? 0.9 : 0.3 + rng() * 0.35; a = 0.35 + rng() * 0.45;
    }
    pos[k*3] = x; pos[k*3+1] = y; pos[k*3+2] = z;
    const b = 0.34 + rng() * 0.66;
    col[k*3] = c[0] * b; col[k*3+1] = c[1] * b; col[k*3+2] = c[2] * b;
    siz[k] = s; alp[k] = a;
  }
  galDisc = new THREE.Group();
  const stars = galPoints(pos, col, siz, alp);
  stars.renderOrder = 2;
  galDisc.add(stars);

  // ---------- 弥散辉光层：大而极淡的柔边点，营造盘面连续辉光（摄影感） ----------
  const NG = Math.round(N * 0.16);
  const gp = new Float32Array(NG * 3), gc = new Float32Array(NG * 3);
  const gs = new Float32Array(NG), ga = new Float32Array(NG);
  for (let k = 0; k < NG; k++){
    let r, th, boost, tries = 0;
    do {
      r = 6 + (-Math.log(1 - rng() * 0.96)) * 26;
      th = rng() * TAU; boost = armBoost(r, th); tries++;
    } while (tries < 4 && rng() > 0.25 + boost);
    gp[k*3] = Math.cos(th) * r; gp[k*3+1] = gauss() * 1.1; gp[k*3+2] = Math.sin(th) * r;
    const warm = r < 30;
    const c = warm ? [1.0, 0.80, 0.55] : [0.72, 0.80, 1.0];
    gc[k*3] = c[0]; gc[k*3+1] = c[1]; gc[k*3+2] = c[2];
    gs[k] = 1.9 + rng() * 3.0;
    ga[k] = (0.010 + boost * 0.020) * Math.max(0.12, 1.1 - r / 115) * Math.min(1, Math.max(0.12, (r - 8) / 22));
  }
  const glowPts = galPoints(gp, gc, gs, ga);
  glowPts.renderOrder = 1;
  galDisc.add(glowPts);

  // ---------- 尘埃带：旋臂内缘暗色柔边点（正常混合，遮挡星光成暗纹） ----------
  const ND = Math.round(N * 0.30);
  const dp = new Float32Array(ND * 3), dc = new Float32Array(ND * 3);
  const ds = new Float32Array(ND), da = new Float32Array(ND);
  for (let k = 0; k < ND; k++){
    const arm = ARMS[Math.floor(rng() * 4)];
    const r = 14 + Math.pow(rng(), 0.66) * 82;
    const th = armTheta(arm, r) - (3.4 / Math.max(r, 14)) + gauss() * 0.045; // 内缘偏移
    dp[k*3] = Math.cos(th) * r; dp[k*3+1] = gauss() * 0.75; dp[k*3+2] = Math.sin(th) * r;
    dc[k*3] = 0.010; dc[k*3+1] = 0.013; dc[k*3+2] = 0.024;
    ds[k] = 1.1 + rng() * 1.7; da[k] = 0.05 + rng() * 0.09;
  }
  const dust = galPoints(dp, dc, ds, da, THREE.NormalBlending);
  dust.renderOrder = 3;
  galDisc.add(dust);
  galaxyScene.add(galDisc);

  // ---------- 核球/棒辉光（克制，防过曝） ----------
  const bulge = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture('rgba(255,233,199,.8)', 'rgba(205,150,88,.22)'),
    blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.11 }));
  bulge.scale.set(30, 20, 1);
  bulge.renderOrder = 1;
  galaxyScene.add(bulge);

  // ---------- 人马座 A*：黑影 + 光子环 + 弱吸积盘（多普勒增亮） ----------
  bhGroup = new THREE.Group();
  const bhShadow = new THREE.Mesh(new THREE.SphereGeometry(1.05, 48, 48),
    new THREE.MeshBasicMaterial({ color: 0x000000 }));
  bhGroup.add(bhShadow);
  // 光子环：始终面向相机的细环（billboard 着色器，含上下次级像增亮）
  bhUniforms = { uTime: { value: 0 } };
  const photonRing = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: bhUniforms,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv;
        vec4 c = modelViewMatrix * vec4(0.0,0.0,0.0,1.0);
        c.xy += (uv - 0.5) * 4.4; gl_Position = projectionMatrix * c; }`,
      fragmentShader: `varying vec2 vUv; uniform float uTime;
        void main(){
          vec2 p = vUv - 0.5; float r = length(p) * 2.0;
          float ring = exp(-pow((r - 0.60) * 14.0, 2.0));
          float arc = 0.75 + 0.45 * abs(p.y) / max(r, 0.001); // 上下次级像更亮
          float flick = 0.92 + 0.08 * sin(uTime * 2.7 + atan(p.y, p.x) * 3.0);
          vec3 col = vec3(1.0, 0.78, 0.52) * ring * arc * flick * 1.6;
          gl_FragColor = vec4(col, ring * 0.95);
        }`,
    }));
  photonRing.renderOrder = 5;
  bhGroup.add(photonRing);
  // 吸积盘：环面着色器——径向温度梯度 + 旋转噪声 + 多普勒束流（一侧增亮）
  const accUniforms = { uTime: { value: 0 } };
  bhGroup.userData.accUniforms = accUniforms;
  const accDisc = new THREE.Mesh(new THREE.RingGeometry(1.55, 5.6, 128, 1),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, uniforms: accUniforms,
      vertexShader: `varying vec2 vP; void main(){ vP = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 vP; uniform float uTime;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main(){
          float r = length(vP);
          float rn = (r - 1.55) / 4.05;
          float ang = atan(vP.y, vP.x);
          float swirl = hash(vec2(floor(ang * 9.0 + uTime * 1.4 / max(rn, 0.12)), floor(rn * 14.0)));
          float bands = 0.72 + 0.28 * sin(rn * 46.0 - uTime * 0.7);
          float doppler = 0.55 + 0.85 * max(0.0, -sin(ang)); // 朝向观测者一侧增亮（示意方位）
          vec3 inner = vec3(1.0, 0.86, 0.62), outer = vec3(0.55, 0.26, 0.12);
          vec3 col = mix(inner, outer, rn) * bands * doppler * (0.75 + swirl * 0.5);
          float alpha = (1.0 - rn) * smoothstep(0.0, 0.10, rn) * 0.92;
          gl_FragColor = vec4(col * 1.25, alpha);
        }`,
    }));
  accDisc.rotation.x = Math.PI / 2 - 0.46;
  accDisc.renderOrder = 4;
  bhGroup.add(accDisc);
  const bhGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture('rgba(255,214,160,.75)', 'rgba(220,130,70,.20)'),
    blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.30 }));
  bhGlow.scale.setScalar(7.5);
  bhGroup.add(bhGlow);
  bhShadow.userData.ref = { body: {
      key: 'sgra', name: '人马座 A* Sagittarius A*', tag: '银河系中心超大质量黑洞',
      facts: { '质量': '约 430 万倍太阳质量', '史瓦西半径': '约 1,270 万 km（0.085 AU）',
               '距太阳': '约 2.6 万光年', '吸积状态': '极弱（辐射效率极低，无相对论性喷流）',
               '成像': '2022 年事件视界望远镜（EHT）公布影像' },
      desc: '银河系中心是一颗<b>超大质量黑洞——人马座 A*</b>，质量约 <b>430 万倍太阳质量</b>。恒星 S2 以 16 年周期绕它运行，近日点速度达光速的 2.5%，其轨道是黑洞存在的直接动力学证据。画面中黑洞本体不发光：纯黑圆面是<b>事件视界阴影</b>，外圈细亮环是被强引力弯折的光子轨道（<b>光子环</b>），周围星光经<b>引力透镜</b>弯曲成像；吸积盘一侧因多普勒束流增亮。与 M87* 不同，人马座 A* 吸积<b>极其微弱</b>、无喷流，辉光已按此克制呈现（尺寸经艺术放大，真实阴影角径仅约 50 微角秒）。' },
    followObj: bhGroup, isGal: true, minD: 5 };
  galaxyPickables.push(bhShadow);
  galaxyScene.add(bhGroup);
  const cLbl = new CSS2DObject(makeLabelEl('人马座 A* · 超大质量黑洞', true));
  cLbl.position.set(0, 7.5, 0);
  galaxyScene.add(cLbl);
  galaxyLabelObjs.push(cLbl);

  // ---------- 太阳标记：光点 + 定位环 + 引线（太阳系在此尺度不可见） ----------
  sunCarrier = new THREE.Group();
  sunCarrier.position.set(Math.cos(SUN_GAL_TH0) * SUN_GAL_R, 0, Math.sin(SUN_GAL_TH0) * SUN_GAL_R);
  sunMiniMesh = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xfff3d0 }));
  const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture('rgba(255,246,220,1)', 'rgba(255,190,95,.45)'),
    blending: THREE.AdditiveBlending, depthWrite: false }));
  sunGlow.scale.setScalar(6.0);
  const ringPts = [];
  for (let k = 0; k <= 64; k++){ const a = TAU * k / 64; ringPts.push(new THREE.Vector3(Math.cos(a) * 2.2, 0, Math.sin(a) * 2.2)); }
  const locRing = new THREE.Line(new THREE.BufferGeometry().setFromPoints(ringPts),
    new THREE.LineBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.6 }));
  locRing.rotation.x = Math.PI / 2.6;
  const leader = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(3.0, 5.0, 0)]),
    new THREE.LineBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.5 }));
  sunCarrier.add(sunMiniMesh, sunGlow, locRing, leader);
  const sunLbl = new CSS2DObject(makeLabelEl('太阳 · 猎户支臂 · 距银心约 2.6 万光年', true));
  sunLbl.position.set(3.0, 6.2, 0);
  sunCarrier.add(sunLbl);
  galaxyLabelObjs.push(sunLbl);
  sunMiniMesh.userData.ref = { body: GALAXY_INFO, followObj: sunCarrier, labelEl: sunLbl.element, isGal: true, minD: 5 };
  galaxyPickables.push(sunMiniMesh);
  galaxyScene.add(sunCarrier);

  // ---------- 太阳轨道圈 + 距离参考环（1 万光年一环） ----------
  const mkCircle = (r, color, opacity, dashed) => {
    const pts = [];
    for (let k = 0; k <= 180; k++){ const a = TAU * k / 180; pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)); }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),
      dashed ? new THREE.LineDashedMaterial({ color, transparent: true, opacity, dashSize: 3.2, gapSize: 2.4 })
             : new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
    if (dashed) line.computeLineDistances();
    return line;
  };
  galaxyScene.add(mkCircle(SUN_GAL_R, 0xffd9a0, 0.28, true));
  [20, 40, 60, 80].forEach(r => galaxyScene.add(mkCircle(r, 0x5f7fb8, 0.08, false)));
  const orbitLbl = new CSS2DObject(makeLabelEl('太阳轨道 · 约 230 km/s · 周期约 2.3 亿年', true));
  orbitLbl.position.set(Math.cos(SUN_GAL_TH0 + 2.4) * SUN_GAL_R, 4, Math.sin(SUN_GAL_TH0 + 2.4) * SUN_GAL_R);
  galaxyScene.add(orbitLbl);
  galaxyLabelObjs.push(orbitLbl);

  // ---------- 旋臂标签 ----------
  ARMS.forEach(arm => {
    const r = 86, th = armTheta(arm, r);
    const lbl = new CSS2DObject(makeLabelEl(arm.name, true));
    lbl.position.set(Math.cos(th) * r, 3.5, Math.sin(th) * r);
    galaxyScene.add(lbl);
    galaxyLabelObjs.push(lbl);
  });
  const orionLbl = new CSS2DObject(makeLabelEl('猎户支臂', true));
  orionLbl.position.set(Math.cos(SUN_GAL_TH0 - 0.55) * (SUN_GAL_R + 10), 3.5, Math.sin(SUN_GAL_TH0 - 0.55) * (SUN_GAL_R + 10));
  galaxyScene.add(orionLbl);
  galaxyLabelObjs.push(orionLbl);
}
updateGalPointScale();
