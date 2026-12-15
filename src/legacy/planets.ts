// @ts-nocheck
/* 中文注释：由旧单文件拆分的遗留模块（共享全局作用域，勿单独改名导出）。 */

/* ---------------- 标签 ---------------- */
function makeLabelEl(text, small){
  const el = document.createElement('div');
  el.className = 'p-label' + (small ? ' sm' : '');
  el.textContent = text;
  return el;
}
const solarLabelObjs = [], galaxyLabelObjs = [];

/* ---------------- 程序化贴图（回退） ---------------- */
const procTexFor = b => {
  switch (b.key){
    case 'mercury': return rockyTexture([155,147,140],[86,80,76],[205,198,190], 130, 11);
    case 'venus':   return gasTexture([[235,208,150],[226,190,120],[240,220,170],[218,182,110]], 21);
    case 'earth':   return earthFallbackTexture();
    case 'mars':    return rockyTexture([193,89,58],[120,48,30],[225,140,95], 60, 33);
    case 'jupiter': return gasTexture([[216,178,138],[168,118,78],[232,214,182],[148,98,66],[210,180,140],[186,140,96],[236,222,196]], 55, true);
    case 'saturn':  return gasTexture([[224,203,150],[208,182,128],[234,216,168],[214,192,140],[226,208,158]], 77);
    case 'uranus':  return gasTexture([[159,214,222],[172,222,230],[150,206,216]], 91);
    case 'neptune': return gasTexture([[79,127,216],[62,102,182],[96,148,228],[70,112,196]], 99);
    case 'pluto':   return rockyTexture([201,178,149],[130,108,86],[236,222,200], 40, 13);
    case 'ceres':   return rockyTexture([140,132,124],[88,82,76],[196,190,182], 30, 17);
  }
};

/* ---------------- 行星与轨道 ---------------- */
const planets = [];
const orbitLines = new THREE.Group();
const moonOrbitLines = [];
const pickablesSolar = [];
let saturnRingU = null, saturnRingMesh = null;   // 土星环着色器引用（每帧更新阴影位置）
scene.add(orbitLines);

for (const b of BODIES){
  const sys = new THREE.Group();
  const radius = bodyR(b.rE);
  const tilt = new THREE.Group();
  tilt.rotation.z = -b.tilt * DEG;
  sys.add(tilt);

  let mesh, cloudMesh = null;
  if (b.key === 'earth'){
    mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, Q.seg, Q.seg),
      new THREE.MeshPhongMaterial({ map: earthFallbackTexture(), specular: new THREE.Color(0x335577), shininess: 16 }));
    loadTexInto(mesh.material, TEX_BASE + 'earthmap1k.jpg', { apply: t => {
      mesh.material.map = t;
      texLoader.load(TEX_BASE + 'earthbump1k.jpg', tb => { mesh.material.bumpMap = tb; mesh.material.bumpScale = .015; mesh.material.needsUpdate = true; }, undefined, ()=>{});
      texLoader.load(TEX_BASE + 'earthspec1k.jpg', ts => { mesh.material.specularMap = ts; mesh.material.specular = new THREE.Color(0x557799); mesh.material.shininess = 22; mesh.material.needsUpdate = true; }, undefined, ()=>{});
    }});
    cloudMesh = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.02, Q.seg, Q.seg),
      new THREE.MeshPhongMaterial({ map: cloudFallbackTexture(), transparent:true, depthWrite:false, opacity:.9 }));
    loadTexInto(cloudMesh.material, TEX_BASE + 'earthcloudmap.jpg', { apply: t => {
      cloudMesh.material.map = t;
      texLoader.load(TEX_BASE + 'earthcloudmaptrans.jpg', ta => { cloudMesh.material.alphaMap = ta; cloudMesh.material.needsUpdate = true; }, undefined, ()=>{});
    }});
    const atmoMesh = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.10, Q.seg, Q.seg),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, transparent:true, blending: THREE.AdditiveBlending, depthWrite:false,
        vertexShader: `varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `varying vec3 vN; void main(){ float f = pow(max(0.0, 0.72 - dot(vN, vec3(0.,0.,1.))), 4.2); gl_FragColor = vec4(0.35, 0.62, 1.0, 1.0) * f * 0.62; }`
      }));
    tilt.add(atmoMesh);
  } else {
    // 行星材质：太阳光为主；夜面加极弱自发光贴图模拟黄道光/星光照明与相机长曝光
    // （纯物理夜面全黑，但天文影像中夜面仍可见极暗细节；光照比 ~12:1 保留昼夜线）
    const planetBaseTex = procTexFor(b);
    mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, Q.seg, Q.seg),
      new THREE.MeshPhongMaterial({
        map: planetBaseTex, emissive: new THREE.Color(0xffffff),
        emissiveMap: planetBaseTex, emissiveIntensity: .05, // 中文注释：夜面更深，昼夜比约 16:1
        shininess: b.key === 'venus' ? 4 : 6, specular: new THREE.Color(0x111111),
      }));
    if (b.tex) loadTexInto(mesh.material, TEX_BASE + b.tex, {
      apply: t => { mesh.material.map = t; mesh.material.emissiveMap = t; }
    });
    if (b.bump) texLoader.load(TEX_BASE + b.bump, tb => { mesh.material.bumpMap = tb; mesh.material.bumpScale = .02; mesh.material.needsUpdate = true; }, undefined, ()=>{});
  }
  tilt.add(mesh);

  // 大气边缘光壳（学习 Atlas 菲涅尔手法）：金星浓密黄 / 火星稀薄尘 / 气态行星各具色调
  const ATMO = {
    venus:   [1.0, .86, .58, 3.0, 1.05],
    mars:    [0.92, .52, .34, 3.6, .55],
    jupiter: [0.75, .64, .50, 3.4, .55],
    saturn:  [0.88, .78, .58, 3.4, .55],
    uranus:  [0.55, .88, .92, 3.2, .6],
    neptune: [0.40, .60, 1.0, 3.2, .65],
  };
  if (ATMO[b.key]){
    const [ar, ag, ab, apow, aint] = ATMO[b.key];
    tilt.add(new THREE.Mesh(new THREE.SphereGeometry(radius * 1.09, 48, 48),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, transparent:true, blending: THREE.AdditiveBlending, depthWrite:false,
        uniforms:{ uColor:{ value:new THREE.Vector3(ar, ag, ab) }, uPow:{ value:apow }, uInt:{ value:aint } },
        vertexShader: `varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `uniform vec3 uColor; uniform float uPow; uniform float uInt; varying vec3 vN;
          void main(){ float f = pow(max(0.0, 0.72 - dot(vN, vec3(0.,0.,1.))), uPow); gl_FragColor = vec4(uColor * f * uInt, 1.0); }`
      })));
  }

  if (b.key === 'saturn'){
    const inner = radius * 1.24, outer = radius * 2.27;
    const g = new THREE.RingGeometry(inner, outer, 160, 1);
    const pos = g.attributes.position, uv = g.attributes.uv;
    for (let k = 0; k < pos.count; k++){
      const d = Math.hypot(pos.getX(k), pos.getY(k));
      uv.setXY(k, (d - inner) / (outer - inner), .5);
    }
    // 土星环着色器（学习 Atlas）：径向贴图 + 行星投在环上的真实阴影
    const white1x = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    white1x.needsUpdate = true;
    saturnRingU = {
      uMap:       { value: detailedRingTexture() },
      uAlpha:     { value: white1x },
      uSunPos:    { value: new THREE.Vector3(0, 0, 0) },   // 太阳始终在原点
      uPlanetPos: { value: new THREE.Vector3() },
      uPlanetR:   { value: radius },
      uAlphaMode: { value: 0 },   // 0=CDN 灰度图取 .g；1=本地 PNG 取 .a
    };
    const ringMat = new THREE.ShaderMaterial({
      uniforms: saturnRingU,
      transparent:true, side: THREE.DoubleSide, depthWrite:false,
      vertexShader: `varying vec2 vUv; varying vec3 vPosW;
        void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vPosW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: `
        uniform sampler2D uMap; uniform sampler2D uAlpha; uniform float uAlphaMode;
        uniform vec3 uSunPos; uniform vec3 uPlanetPos; uniform float uPlanetR;
        varying vec2 vUv; varying vec3 vPosW;
        void main(){
          vec3 base = texture2D(uMap, vec2(vUv.x, .5)).rgb;
          float alpha = uAlphaMode > 0.5 ? texture2D(uAlpha, vec2(vUv.x, .5)).a
                                         : texture2D(uAlpha, vec2(vUv.x, .5)).g;
          // 行星投影：环上点向太阳方向投影，落在行星圆柱内则变暗（软边缘）
          vec3 L = normalize(uSunPos - uPlanetPos);
          vec3 rel = vPosW - uPlanetPos;
          float t = dot(rel, L);
          float shadow = 1.0;
          if (t < 0.0){
            float d = length(rel - t * L);
            shadow = mix(0.16, 1.0, smoothstep(uPlanetR * .88, uPlanetR * 1.04, d));
          }
          // 受光面微差：环平面朝光面略亮
          float lit = 0.82 + 0.18 * abs(normalize(uSunPos - vPosW).y);
          gl_FragColor = vec4(base * shadow * lit, alpha * .96);
        }`
    });
    const ring = new THREE.Mesh(g, ringMat);
    ring.rotation.x = -Math.PI / 2;
    tilt.add(ring);
    saturnRingMesh = ring;
    // 真实贴图：色彩 + 透明纹理（gif 灰度通道作 alpha）
    texLoader.load(TEX_BASE + 'saturnringcolor.jpg', t => {
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(Q.aniso, maxAniso);
      saturnRingU.uMap.value = t;
    }, undefined, ()=>{});
    texLoader.load(TEX_BASE + 'saturnringpattern.gif', t => { saturnRingU.uAlpha.value = t; }, undefined, () => {
      texLoader.load('assets/tex/saturn-ring-alpha.png', t => {
        t.colorSpace = THREE.SRGBColorSpace;
        saturnRingU.uMap.value = t; saturnRingU.uAlpha.value = t; saturnRingU.uAlphaMode.value = 1;
      }, undefined, ()=>{});
    });
  }
  if (b.key === 'uranus'){
    const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 1.6, radius * 1.72, 96),
      new THREE.MeshBasicMaterial({ color:0xa8c8d0, transparent:true, opacity:.3, side:THREE.DoubleSide, depthWrite:false }));
    ring.rotation.x = -Math.PI / 2;
    tilt.add(ring);
  }

  const pts = [], v = new THREE.Vector3();
  for (let k = 0; k < 256; k++){
    keplerScenePos(Object.assign({}, b, { L0: b.peri, T: 360 }), 360 * k / 256, v);
    pts.push(v.clone());
  }
  const orbit = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(pts),
    b.dwarf
      ? new THREE.LineDashedMaterial({ color: b.color, transparent:true, opacity:.45, dashSize:2.6, gapSize:1.8 })
      : new THREE.LineBasicMaterial({ color: b.color, transparent:true, opacity:.38 }));
  if (b.dwarf) orbit.computeLineDistances();
  orbitLines.add(orbit);

  const label = new CSS2DObject(makeLabelEl(b.name.split(' ')[0] + (b.dwarf ? ' ·矮行星' : '')));
  label.position.set(0, radius + 1.2, 0);
  sys.add(label);
  solarLabelObjs.push(label);

  const moons = [];
  if (b.moonDefs){
    MOON_DEFS[b.moonDefs].forEach((md, idx) => {
      const mGroup = new THREE.Group();
      mGroup.rotation.x = (idx * 1.7 - 2) * DEG;
      const mr = Math.max(0.14, bodyR(md.rE));
      const mm = new THREE.Mesh(new THREE.SphereGeometry(mr, 24, 24),
        new THREE.MeshPhongMaterial({ shininess: 2, specular: new THREE.Color(0x0a0a0a) }));
      mm.material.map = md.proc === 'titan'
        ? gasTexture([[214,150,72],[198,132,58],[228,168,90]], 61)
        : rockyTexture(md.proc[0], md.proc[1], md.proc[2], md.craters, 31 + idx * 7);
      const mLabel = new CSS2DObject(makeLabelEl(md.name.split(' ')[0], true));
      mLabel.position.set(0, mr + .5, 0);
      mm.add(mLabel);
      solarLabelObjs.push(mLabel);
      mGroup.add(mm);
      const cp = [];
      for (let k = 0; k <= 72; k++){
        const a = TAU * k / 72;
        cp.push(new THREE.Vector3(Math.cos(a) * md.dist, 0, Math.sin(a) * md.dist));
      }
      const circ = new THREE.Line(new THREE.BufferGeometry().setFromPoints(cp),
        new THREE.LineBasicMaterial({ color: 0x8fa8cc, transparent:true, opacity:.16 }));
      mGroup.add(circ);
      moonOrbitLines.push(circ);
      tilt.add(mGroup);
      const ref = { body: md, mesh: mm, followObj: mm, labelEl: mLabel.element, isMoonObj: true, minD: .4 };
      mm.userData.ref = ref;
      pickablesSolar.push(mm);
      moons.push({ ...md, group: mGroup, mesh: mm, ref, phase: idx * 2.1 + 1 });
    });
  }

  scene.add(sys);
  const obj = { body:b, sys, tilt, mesh, cloudMesh, radius, orbit, label, moons, labelEl: label.element,
                followObj: sys, isPlanet: true, minD: Math.max(.6, radius * 1.45) };
  planets.push(obj);
  pickablesSolar.push(mesh);
  mesh.userData.ref = obj;
}

/* ---------------- 月球 ---------------- */
const moonOrbitGroup = new THREE.Group();
moonOrbitGroup.rotation.x = MOON_INC * DEG;
const MOON_R = bodyR(0.2724);
const moonMesh = new THREE.Mesh(new THREE.SphereGeometry(MOON_R, 32, 32),
  new THREE.MeshPhongMaterial({ map: rockyTexture([176,172,166],[96,92,88],[224,220,214], 90, 71), shininess: 2, specular: new THREE.Color(0x0a0a0a) }));
loadTexInto(moonMesh.material, TEX_BASE + 'moonmap1k.jpg');
texLoader.load(TEX_BASE + 'moonbump1k.jpg', tb => { moonMesh.material.bumpMap = tb; moonMesh.material.bumpScale = .02; moonMesh.material.needsUpdate = true; }, undefined, ()=>{});
const moonLabel = new CSS2DObject(makeLabelEl('月球', true));
moonLabel.position.set(0, MOON_R + .5, 0);
moonMesh.add(moonLabel);
solarLabelObjs.push(moonLabel);
{
  const cp = [];
  for (let k = 0; k <= 96; k++){
    const a = TAU * k / 96;
    cp.push(new THREE.Vector3(Math.cos(a) * MOON_DIST, 0, Math.sin(a) * MOON_DIST));
  }
  const circ = new THREE.Line(new THREE.BufferGeometry().setFromPoints(cp),
    new THREE.LineBasicMaterial({ color: 0x8fa8cc, transparent:true, opacity:.2 }));
  moonOrbitGroup.add(circ);
  moonOrbitLines.push(circ);
}
moonOrbitGroup.add(moonMesh);

/* ---------------- 人造卫星（真实周期 + 精化模型） ---------------- */
// 太阳能帆板贴图：电池片网格（帆板结构辨识度关键）
const panelTexBlue = canvasTexture(64, 64, (ctx, w, h) => {
  ctx.fillStyle = '#16305e'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(120,160,230,.75)'; ctx.lineWidth = 2;
  for (let i = 1; i < 4; i++){
    ctx.beginPath(); ctx.moveTo(i * w / 4, 0); ctx.lineTo(i * w / 4, h); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * h / 4); ctx.lineTo(w, i * h / 4); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(210,230,255,.5)';
  ctx.fillRect(0, 0, w, 2); ctx.fillRect(0, h - 2, w, 2);
});
const panelTexGold = canvasTexture(64, 64, (ctx, w, h) => {
  ctx.fillStyle = '#8a6a2e'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(240,214,150,.7)'; ctx.lineWidth = 2;
  for (let i = 1; i < 4; i++){
    ctx.beginPath(); ctx.moveTo(i * w / 4, 0); ctx.lineTo(i * w / 4, h); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * h / 4); ctx.lineTo(w, i * h / 4); ctx.stroke();
  }
});
function panelMesh(w, h, tex){
  return new THREE.Mesh(new THREE.BoxGeometry(w, .006, h),
    new THREE.MeshPhongMaterial({ map: tex, shininess: 90, specular: new THREE.Color(0x8899bb), side: THREE.DoubleSide }));
}
function metalMat(color){ return new THREE.MeshPhongMaterial({ color, shininess: 55, specular: new THREE.Color(0x777777) }); }

// 国际空间站：主桁架 + 4 对大型帆板 + 多舱段 + 散热板
function buildISS(){
  const g = new THREE.Group();
  // 主桁架（ Integrated Truss Structure ）
  g.add(new THREE.Mesh(new THREE.BoxGeometry(.17, .007, .007), metalMat(0xb8bec8)));
  // 4 对太阳能帆板（含格状纹理）
  [-.075, -.048, .048, .075].forEach(x => {
    [1, -1].forEach(sgn => {
      const p = panelMesh(.016, .032, panelTexBlue);
      p.position.set(x, .012 * sgn, 0);
      p.rotation.x = Math.PI / 2;
      g.add(p);
    });
  });
  // 加压舱段群（Zarya / Destiny / Node 2 / 气闸）
  const mods = [[-.02, .028, 0xd6dce4], [.008, .034, 0xe4e8ee], [.036, .022, 0xd6dce4], [.052, .016, 0xc9ced6]];
  mods.forEach(([z, len, c]) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(.011, .011, len, 10), metalMat(c));
    m.rotation.x = Math.PI / 2; m.position.z = z;
    g.add(m);
  });
  // 节点舱 + 穹顶舱
  const node = new THREE.Mesh(new THREE.SphereGeometry(.013, 10, 10), metalMat(0xeef1f5));
  node.position.z = -.045; g.add(node);
  const cupola = new THREE.Mesh(new THREE.SphereGeometry(.007, 8, 8, 0, TAU, 0, Math.PI / 2.2), metalMat(0x2c3440));
  cupola.position.set(0, -.011, -.03); g.add(cupola);
  // 散热板（白色，垂直展开）
  [-1, 1].forEach(sgn => {
    const rad = new THREE.Mesh(new THREE.BoxGeometry(.004, .02, .045), metalMat(0xf2f5f8));
    rad.position.set(.015 * sgn, .014, -.02);
    g.add(rad);
  });
  return g;
}
// 天宫：天和核心舱 + 问天/梦天实验舱（T 字构型）+ 三对帆板
function buildCSS(){
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.CylinderGeometry(.011, .011, .05, 12), metalMat(0xdfe3ea));
  core.rotation.x = Math.PI / 2; g.add(core);
  const dock = new THREE.Mesh(new THREE.SphereGeometry(.011, 10, 10), metalMat(0xeef1f5));
  dock.position.z = .031; g.add(dock);
  [-1, 1].forEach(sgn => {
    const lab = new THREE.Mesh(new THREE.CylinderGeometry(.009, .009, .03, 10), metalMat(0xd6dce4));
    lab.rotation.z = Math.PI / 2; lab.position.x = .026 * sgn;
    g.add(lab);
    const w = panelMesh(.028, .012, panelTexBlue);
    w.position.set(.052 * sgn, .008, 0);
    g.add(w);
    const w2 = panelMesh(.028, .012, panelTexBlue);
    w2.position.set(.052 * sgn, -.008, 0);
    g.add(w2);
  });
  [-1, 1].forEach(sgn => {
    const w = panelMesh(.014, .026, panelTexBlue);
    w.position.set(0, .012 * sgn, -.04);
    g.add(w);
  });
  return g;
}
// 哈勃望远镜：镜筒 + 遮光罩 + 孔径圈 + 双翼帆板 + 天线
function buildHST(){
  const g = new THREE.Group();
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .058, 14), metalMat(0xcdd4dd));
  g.add(tube);
  const foil = new THREE.Mesh(new THREE.CylinderGeometry(.0125, .0125, .02, 14), metalMat(0xc9a34e));
  foil.position.y = .019; g.add(foil);
  const ap = new THREE.Mesh(new THREE.CylinderGeometry(.013, .013, .008, 14), metalMat(0x1d232c));
  ap.position.y = -.031; g.add(ap);
  [-1, 1].forEach(sgn => {
    const w = panelMesh(.022, .05, panelTexBlue);
    w.position.set(.024 * sgn, .006, 0);
    w.rotation.z = Math.PI / 2;
    g.add(w);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(.008, 8, 6, 0, TAU, 0, Math.PI / 2.6),
      new THREE.MeshPhongMaterial({ color: 0xf0f2f5, side: THREE.DoubleSide }));
    dish.position.set(.014 * sgn, -.012, .012);
    dish.rotation.x = 2.2;
    g.add(dish);
  });
  return g;
}
// 北斗三号 GEO 卫星：金色主体 + 双翼各 4 片帆板 + 蝶形天线 + 推进部
function buildGEO(){
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(.02, .02, .024), metalMat(0xc9a34e));
  g.add(body);
  [-1, 1].forEach(sgn => {
    for (let k = 0; k < 4; k++){
      const seg = panelMesh(.011, .02, panelTexBlue);
      seg.position.set((.016 + k * .0125) * sgn, 0, 0);
      g.add(seg);
    }
  });
  const dish = new THREE.Mesh(new THREE.SphereGeometry(.011, 10, 8, 0, TAU, 0, Math.PI / 2.3),
    new THREE.MeshPhongMaterial({ color: 0xf0f2f5, side: THREE.DoubleSide }));
  dish.rotation.x = Math.PI / 1.7;
  g.add(dish);
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(.0015, .0015, .02, 6), metalMat(0x9aa2ac));
  boom.rotation.x = Math.PI / 2; boom.position.z = .02;
  g.add(boom);
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(.004, .002, .006, 8), metalMat(0x565c66));
  nozzle.position.z = -.017;
  g.add(nozzle);
  return g;
}
// 卫星轨道：距离类压缩 fDist，真实比值 1.1 / 6.6 R⊕（LEO / GEO）
const SATS = [
  { key:'iss',     info: SAT_INFO.iss,     r: fDist(1.10), inc: 51.6, periodMin: 92.7, geo:false, build: buildISS },
  { key:'css',     info: SAT_INFO.css,     r: fDist(1.09), inc: 41.5, periodMin: 92.0, geo:false, build: buildCSS },
  { key:'hst',     info: SAT_INFO.hst,     r: fDist(1.14), inc: 28.5, periodMin: 95.5, geo:false, build: buildHST },
  { key:'beidou',  info: SAT_INFO.beidou,  r: GEO_DIST,      inc: 0,    periodMin: null, geo:true,  build: buildGEO },
];
const earthObj = planets.find(p => p.body.key === 'earth');
const satsRoot = new THREE.Group();
const satRuntime = [];
SATS.forEach((s, idx) => {
  const orbitGroup = new THREE.Group();
  orbitGroup.rotation.x = s.inc * DEG;
  orbitGroup.rotation.y = idx * 1.35;
  const mesh = s.build();
  const lbl = new CSS2DObject(makeLabelEl(s.info.name.split(' ')[0], true));
  lbl.position.set(0, .06, 0);
  mesh.add(lbl);
  solarLabelObjs.push(lbl);
  orbitGroup.add(mesh);
  satsRoot.add(orbitGroup);
  const ref = { body: s.info, mesh, followObj: mesh, labelEl: lbl.element, isSatObj: true, minD: .3 };
  mesh.userData.ref = ref;
  pickablesSolar.push(mesh);
  satRuntime.push({ ...s, mesh, ref });
});
earthObj.tilt.add(satsRoot);
earthObj.sys.add(moonOrbitGroup);

/* ---------------- 彗星系统（真实轨道根数 · J2000 近似） ----------------
   彗核独立贴图 + 彗发辉光 + 双尾（尘埃尾/离子尾，始终背向太阳，长度随日心距伸缩） */
const COMET_TAIL_DUST = (r, g, b) => canvasTexture(256, 32, (ctx, w, h) => {
  for (let x = 0; x < w; x++){
    const t = x / w;
    const a = .62 * Math.pow(1 - t, 1.7);                       // 头亮尾暗
    const half = (h / 2) * (.2 + .8 * Math.pow(t, .5)) * (1 - t * .35);  // 细→宽→微收
    ctx.fillStyle = `rgba(${r},${g},${b},${a.toFixed(3)})`;
    ctx.fillRect(x, h / 2 - half, 1, Math.max(1, half * 2));
  }
});
const COMET_TAIL_ION = (r, g, b) => canvasTexture(192, 12, (ctx, w, h) => {
  for (let x = 0; x < w; x++){
    const t = x / w;
    const a = .5 * Math.pow(1 - t, 2.0);
    const half = (h / 2) * (.35 + .65 * Math.pow(t, .35)) * (1 - t * .3);
    ctx.fillStyle = `rgba(${r},${g},${b},${a.toFixed(3)})`;
    ctx.fillRect(x, h / 2 - half, 1, Math.max(1, half * 2));
  }
});
const COMETS = [
  { key:'halley', name:'1P/哈雷彗星', color:0x8fb8e8,
    elems:{ L0: 177.7, peri: 111.33, node: 58.42, i: 162.26, e: .967, a: 17.834, T: 27509 },
    qAU: .587, QAU: 35.1, nucleus:[46,42,40], craters: 26, seed: 801,
    comaRGB:[178,205,255], dustRGB:[255,238,214], ionRGB:[132,170,255],
    comaBase: 1.9, dustLen: 9, dustW: 1.5, ionLen: 11, ionW: .7,
    facts:{ 近日点: '0.587 AU', 远日点: '35.1 AU', 公转周期: '约 75.3 年', 偏心率: '0.967（逆行轨道）',
      彗核尺寸: '约 15 × 8 km', 上次回归: '1986 年 2 月（近似）', 下次回归: '2061 年年中（近似）' },
    desc: '<b>最著名的短周期彗星</b>，也是第一颗被确认周期性回归的彗星（哈雷 1705 年计算）。轨道<b>逆行</b>（倾角 162°，与行星公转方向相反），远日点接近海王星轨道之外。猎户座流星雨与宝瓶座 η 流星雨都是它遗撒的尘埃。<span class="em">轨道根数为近似值</span>。' },
  { key:'encke', name:'2P/恩克彗星', color:0xa8c8b8,
    elems:{ L0: 260.6, peri: 186.55, node: 334.57, i: 11.78, e: .848, a: 2.215, T: 1206 },
    qAU: .336, QAU: 4.09, nucleus:[74,80,90], craters: 22, seed: 802,
    comaRGB:[200,225,255], dustRGB:[240,240,230], ionRGB:[150,190,255],
    comaBase: 1.3, dustLen: 5.5, dustW: 1.1, ionLen: 7, ionW: .5,
    facts:{ 近日点: '0.336 AU', 远日点: '4.09 AU', 公转周期: '约 3.3 年（最短之一）', 偏心率: '0.848',
      彗核尺寸: '约 4.8 km', 上次回归: '2023 年 10 月（近似）', 下次回归: '2027 年年初（近似）' },
    desc: '<b>公转周期最短的彗星之一</b>（3.3 年），已被观测回归 60 多次。也是金牛座流星雨的母体，其残骸流使 11 月夜空出现火流星。<span class="em">轨道根数为近似值</span>。' },
  { key:'67p', name:'67P/楚留莫夫-格拉西缅科', color:0xc9c2b4,
    elems:{ L0: 159.8, peri: 12.78, node: 58.42, i: 7.04, e: .641, a: 3.463, T: 2352 },
    qAU: 1.243, QAU: 5.68, nucleus:[78,70,60], craters: 30, seed: 803,
    comaRGB:[232,232,226], dustRGB:[245,242,232], ionRGB:[160,195,255],
    comaBase: 1.5, dustLen: 6.5, dustW: 1.2, ionLen: 8, ionW: .55,
    facts:{ 近日点: '1.243 AU', 远日点: '5.68 AU', 公转周期: '约 6.4 年', 偏心率: '0.641',
      彗核尺寸: '约 4.3 × 4.1 km（双瓣形）', 上次回归: '2021 年 11 月（近似）', 下次回归: '2028 年（近似）' },
    desc: '<b>罗塞塔号探测器</b>2014 年抵达并释放菲莱着陆器，首次实现彗核表面软着陆。彗核呈双瓣结构，像一只橡皮鸭——证明很多彗核由两个天体低速融合而成。<span class="em">轨道根数为近似值</span>。' },
  { key:'swift', name:'109P/斯威夫特-塔特尔彗星', color:0xb4a8d8,
    elems:{ L0: 133.98, peri: 152.98, node: 139.38, i: 113.45, e: .963, a: 26.09, T: 48685 },
    qAU: .96, QAU: 51.2, nucleus:[51,48,44], craters: 24, seed: 804,
    comaRGB:[186,178,255], dustRGB:[250,244,226], ionRGB:[140,160,255],
    comaBase: 2.0, dustLen: 9.5, dustW: 1.5, ionLen: 12, ionW: .7,
    facts:{ 近日点: '0.96 AU', 远日点: '51.2 AU', 公转周期: '约 133 年', 偏心率: '0.963',
      彗核尺寸: '约 26 km（已知最大活跃彗核之一）', 上次回归: '1992 年 12 月（近似）', 下次回归: '2126 年 7 月（近似）' },
    desc: '<b>英仙座流星雨的母体</b>——每年 8 月的流星雨就是穿过它轨道的尘埃带造成的。1862 年被独立发现，与 1992 年回归间隔正好一个周期。<span class="em">轨道根数为近似值</span>。' },
];
const cometRuntime = [];
// 椭圆轨道取样点（偏近点角均匀采样，保证近日点弧线不稀疏）
function cometOrbitPoint(cb, E, target){
  const xv = Math.cos(E) - cb.e, yv = Math.sqrt(1 - cb.e * cb.e) * Math.sin(E);
  const nu = Math.atan2(yv, xv);
  const rAU = cb.a * (1 - cb.e * Math.cos(E));
  const rS = orbitR(rAU);
  const w = (cb.peri - cb.node) * DEG, O = cb.node * DEG, inc = cb.i * DEG;
  const cO = Math.cos(O), sO = Math.sin(O), cv = Math.cos(w + nu), sv = Math.sin(w + nu), ci = Math.cos(inc), si = Math.sin(inc);
  return target.set((cO * cv - sO * sv * ci) * rS, sv * si * rS, -(sO * cv + cO * sv * ci) * rS);
}
for (const c of COMETS){
  const sys = new THREE.Group();
  // 彗核：独立岩石贴图（每颗颜色/陨坑数不同）
  const nr = .17;
  const nucleus = new THREE.Mesh(new THREE.SphereGeometry(nr, 20, 20),
    new THREE.MeshPhongMaterial({ map: rockyTexture(c.nucleus, [30,28,26], [150,146,140], c.craters, c.seed), shininess: 2, specular: new THREE.Color(0x090909) }));
  sys.add(nucleus);
  // 彗发辉光
  const coma = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(`rgba(${c.comaRGB[0]},${c.comaRGB[1]},${c.comaRGB[2]},.9)`, 'rgba(120,150,220,.15)'),
    blending: THREE.AdditiveBlending, depthWrite:false, opacity:.5 }));
  coma.scale.setScalar(c.comaBase);
  sys.add(coma);
  // 尘埃尾 + 离子尾：sprite center=(0,.5) 让尾从彗核出发，旋转对准背阳方向
  const dust = new THREE.Sprite(new THREE.SpriteMaterial({
    map: COMET_TAIL_DUST(...c.dustRGB), blending: THREE.AdditiveBlending, depthWrite:false, opacity:.5 }));
  dust.center.set(0, .5);
  dust.scale.set(c.dustLen, c.dustW, 1);
  const ion = new THREE.Sprite(new THREE.SpriteMaterial({
    map: COMET_TAIL_ION(...c.ionRGB), blending: THREE.AdditiveBlending, depthWrite:false, opacity:.4 }));
  ion.center.set(0, .5);
  ion.scale.set(c.ionLen, c.ionW, 1);
  sys.add(dust, ion);
  scene.add(sys);
  // 轨道虚线
  const pts = [], v = new THREE.Vector3();
  for (let k = 0; k < 512; k++){
    cometOrbitPoint(c.elems, TAU * k / 512, v);
    pts.push(v.clone());
  }
  const orbit = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineDashedMaterial({ color: c.color, transparent:true, opacity:.42, dashSize:3, gapSize:2.2 }));
  orbit.computeLineDistances();
  orbitLines.add(orbit);
  // 轨道标注（远日点附近）：轨道信息标签
  const M0 = (c.elems.L0 - c.elems.peri) * DEG;
  let tAp = (Math.PI - M0) / TAU * c.elems.T;
  if (tAp < 0) tAp += c.elems.T;
  cometOrbitPoint(c.elems, Math.PI, v);
  const noteLbl = new CSS2DObject(makeLabelEl(`${c.name} 轨道 · 近日点 ${c.qAU} AU / 远日点 ${c.QAU} AU`, true));
  noteLbl.position.copy(v).add(new THREE.Vector3(0, 2.5, 0));
  scene.add(noteLbl);
  solarLabelObjs.push(noteLbl);
  // 彗核标签 + 可点击资料
  const lbl = new CSS2DObject(makeLabelEl(c.name, true));
  lbl.position.set(0, nr + .55, 0);
  nucleus.add(lbl);
  solarLabelObjs.push(lbl);
  const info = { name: c.name, tag: '彗星 · Comet', facts: c.facts, desc: c.desc };
  const ref = { body: info, mesh: nucleus, followObj: nucleus, labelEl: lbl.element, minD: .4 };
  nucleus.userData.ref = ref;
  pickablesSolar.push(nucleus);
  cometRuntime.push({ elems: c.elems, sys, nucleus, coma, dust, ion, comaBase: c.comaBase,
    dustLen: c.dustLen, dustW: c.dustW, ionLen: c.ionLen, ionW: c.ionW, ref });
}

const moonRef = { body: MOON_INFO, mesh: moonMesh, followObj: moonMesh, labelEl: moonLabel.element, isMoonObj: true, minD: .5 };
moonMesh.userData.ref = moonRef;
pickablesSolar.push(moonMesh);

/* ---------------- 小行星带 ---------------- */
const beltGroup = new THREE.Group();
{
  const geo = new THREE.DodecahedronGeometry(0.16, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0x8a7f72, roughness: .95 });
  const N = Q.belt;
  const inst = new THREE.InstancedMesh(geo, mat, N);
  const rng = makeRng(2026), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
  beltGroup.userData.angles = [];
  for (let k = 0; k < N; k++){
    const r = 64 + rng() * 30;                 // 火星(48)与木星(114)轨道之间
    const a = rng() * TAU, y = (rng() - .5) * 3;
    p.set(Math.cos(a) * r, y, Math.sin(a) * r);
    e.set(rng() * TAU, rng() * TAU, rng() * TAU); q.setFromEuler(e);
    s.setScalar(.3 + rng() * 1.0);
    m.compose(p, q, s);
    inst.setMatrixAt(k, m);
    beltGroup.userData.angles.push({ a, r, w: .16 * Math.pow(66 / r, 1.5), y, s: s.x });
  }
  beltGroup.add(inst);
  scene.add(beltGroup);
}

/* ---------------- 奥尔特云（太阳系模式：示意球壳） ---------------- */
const oortGroup = new THREE.Group();
{
  const N = Q.oort;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const rng = makeRng(88);
  for (let k = 0; k < N; k++){
    const th = rng() * TAU, ph = Math.acos(rng() * 2 - 1);
    const R = orbitR(50) + Math.pow(rng(), .7) * orbitR(70) * 0.4;   // 50–78 AU（冥王星 39.5 AU 之外），内密外疏
    pos[k*3] = R * Math.sin(ph) * Math.cos(th);
    pos[k*3+1] = R * Math.cos(ph);
    pos[k*3+2] = R * Math.sin(ph) * Math.sin(th);
    const b = .3 + rng() * .5;
    col[k*3] = .75*b; col[k*3+1] = .82*b; col[k*3+2] = 1.0*b;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  oortGroup.add(new THREE.Points(g, new THREE.PointsMaterial({
    size: 2.2, map: roundStarTex, vertexColors:true, sizeAttenuation:false, transparent:true, opacity:.5, depthWrite:false, blending: THREE.AdditiveBlending })));
  scene.add(oortGroup);
}

/* ---------------- 星空点 + 银河背景（两个场景共用纹理） ---------------- */
const milkyTexture = milkyWayFallbackTexture();   // 先用程序化，真实贴图加载成功后替换
function applyMilky(srcTex){
  milkyTexture.image = srcTex.image; milkyTexture.needsUpdate = true;
  milkyTexture.anisotropy = Math.min(Q.aniso, maxAniso);
  if (skyMat) { skyMat.map = milkyTexture; skyMat.needsUpdate = true; }
  if (galSkyMat) { galSkyMat.map = milkyTexture; galSkyMat.needsUpdate = true; }
}
// 三级加载：SD 快速提升清晰度 → HD 大图后台替换 → 备源兜底
texLoader.load(MILKY_URL_SD, t => {
  t.colorSpace = THREE.SRGBColorSpace;
  applyMilky(t);
  texLoader.load(MILKY_URL_HD, th => { th.colorSpace = THREE.SRGBColorSpace; applyMilky(th); }, undefined, ()=>{});
}, undefined, () => texLoader.load('assets/tex/milky-fallback.jpg', t => { t.colorSpace = THREE.SRGBColorSpace; applyMilky(t); },
  undefined, () => texLoader.load(MILKY_URL_ALT, t => { t.colorSpace = THREE.SRGBColorSpace; applyMilky(t); }, undefined, ()=>{})));
let skyMat = null, galSkyMat = null;

function buildSky(targetScene, dimFactor){
  // 太阳系模式大幅压暗银河背景（真实：从太阳系内看银河只是一条暗淡光带，
  // 深空接近纯黑），让太阳的暖金辉光得以显现；银河模式保留原始亮度。
  const mat = new THREE.MeshBasicMaterial({
    map: milkyTexture, side: THREE.BackSide, depthWrite:false,
    color: new THREE.Color(dimFactor, dimFactor, dimFactor * 1.04),
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2600, 48, 32), mat);
  sky.rotation.y = 2.2;   // 银河带方位摆一摆，避免与黄道完全同向
  targetScene.add(sky);
  return mat;
}
skyMat = buildSky(scene, 0.20);       // 太阳系：深空暗背景
galSkyMat = buildSky(galaxyScene, 0.13); // 中文注释：银河模式背景压暗，突出银盘本体（全景不在银河内部）

function buildStars(targetScene, N, size){
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const rng = makeRng(7);
  for (let k = 0; k < N; k++){
    const th = rng() * TAU, ph = Math.acos(rng() * 2 - 1), R = 1700 + rng() * 500;
    pos[k*3] = R * Math.sin(ph) * Math.cos(th);
    pos[k*3+1] = R * Math.cos(ph);
    pos[k*3+2] = R * Math.sin(ph) * Math.sin(th);
    const t = rng(), c = t < .75 ? [.85,.9,1] : t < .9 ? [1,.95,.8] : [1,.85,.7];
    const b = .45 + rng() * .55;
    col[k*3] = c[0]*b; col[k*3+1] = c[1]*b; col[k*3+2] = c[2]*b;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  targetScene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: size * 1.7, map: roundStarTex, vertexColors:true, sizeAttenuation:false, transparent:true, opacity:.85, depthWrite:false, blending: THREE.AdditiveBlending })));
}
buildStars(scene, Math.round(Q.stars * .7), 1.8);
buildStars(galaxyScene, Math.round(Q.stars * .7), 1.8);

/* ---------------- 日食 / 月食阴影系统 ---------------- */
const UMBRA_R = 0.10, PENUMBRA_R = 0.24;   // 阴影大小经视觉放大（真实本影仅地球半径的 1/64）
const eclipseGroup = new THREE.Group();
scene.add(eclipseGroup);
function makeDisc(r, color, opacity){
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 40),
    new THREE.MeshBasicMaterial({ color, transparent:true, opacity, depthWrite:false, side:THREE.DoubleSide }));
  m.visible = false;
  eclipseGroup.add(m);
  return m;
}
const umbraDisc   = makeDisc(UMBRA_R, 0x000000, .9);
const penumbraDisc= makeDisc(PENUMBRA_R, 0x000814, .4);
const lunarDisc   = makeDisc(0.32, 0x2a0c08, .75);
function makeCone(rTop, rBottom, color, opacity){
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, 1, 24, 1, true),
    new THREE.MeshBasicMaterial({ color, transparent:true, opacity, depthWrite:false, side:THREE.DoubleSide }));
  m.visible = false;
  eclipseGroup.add(m);
  return m;
}
const solarCone = makeCone(UMBRA_R, MOON_R * .95, 0x000000, .3);
const lunarCone = makeCone(.5, 1.9, 0x1a0503, .3);
const UP = new THREE.Vector3(0, 1, 0);
function orientCone(cone, from, to){
  const dir = to.clone().sub(from);
  const len = dir.length();
  cone.position.copy(from).addScaledVector(dir, .5);
  cone.quaternion.setFromUnitVectors(UP, dir.normalize());
  cone.scale.set(1, len, 1);
}
// 日月地对齐角（用于检测与演示搜索）
const _e = new THREE.Vector3(), _m = new THREE.Vector3(), _sd = new THREE.Vector3(), _mn = new THREE.Vector3();
function eclipseSeps(days){
  keplerScenePos(BODIES[2], days, _e);           // 地球
  moonLocalPos(days, _m);                        // 地球系内月球方向
  _sd.copy(_e).negate().normalize();             // 太阳方向（从地球看）
  _mn.copy(_m).normalize();
  const solar = Math.acos(THREE.MathUtils.clamp(_mn.dot(_sd), -1, 1));
  const lunar = Math.acos(THREE.MathUtils.clamp(_mn.dot(_sd), -1, 1) * -1);
  return { solar, lunar };
}
function findNextSolarEclipse(){
  const t0 = simDays;
  for (let d = 0; d < 5000; d += .1){
    if (eclipseSeps(t0 + d).solar < SOLAR_T){
      // 细化到最小分离角
      let bestD = d, bestS = Infinity;
      for (let dd = d - .2; dd <= d + .2; dd += .004){
        const s = eclipseSeps(t0 + dd).solar;
        if (s < bestS){ bestS = s; bestD = dd; }
      }
      return t0 + bestD;
    }
  }
  return null;
}

