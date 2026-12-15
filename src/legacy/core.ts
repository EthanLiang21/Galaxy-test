// @ts-nocheck
/* 中文注释：由旧单文件拆分的遗留模块（共享全局作用域，勿单独改名导出）。 */

/* ================================================================
 * 太阳系 3D 交互模拟 v3
 * 新增：真实时间比例、日月食阴影（含演示）、银河背景（ESO 全景）、
 *       银河系模式（太阳携带行星的银河公转 + 奥尔特云）、
 *       WASD 自由飞行 + 移动端摇杆、行星视角折叠面板、比例拉开
 * ================================================================ */

// v5：无开场加载屏；引擎加载失败时才生成一个极简错误提示
function fatalEngineError(msg){
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;inset:0;z-index:99;display:flex;align-items:center;justify-content:center;background:#04060c;color:#ff9d7a;font:13px/1.7 "Noto Sans SC",sans-serif;padding:20px;text-align:center;';
  el.textContent = msg;
  document.body.appendChild(el);
}
const THREE = window.THREE;
if (!THREE || !THREE.OrbitControls || !THREE.CSS2DRenderer || !THREE.EffectComposer || !THREE.UnrealBloomPass){
  fatalEngineError('三维引擎加载失败：本地 three.min.js 未能就绪，请刷新页面重试。');
  throw new Error('three bundle incomplete');
}
const { OrbitControls, CSS2DRenderer, CSS2DObject,
        EffectComposer, RenderPass, UnrealBloomPass, OutputPass } = THREE;

/* ---------------- 设置持久化与画质档位 ---------------- */
const SAVE_KEY = 'solsys-v6-settings';
/* 画质档：dpr 控制分辨率缩放（直接决定 Shader 片元开销）；
   solarGran 控制米粒组织采样强度；后处理仅中高档启用。日冕为单 quad，开销恒定。 */
const QUALITY = {
  low:   { key:'low',   dpr: 1,   seg: 32, stars: 1400, belt: 600,  oort: 1200, aniso: 1, solarGran: 0.6, wind: 500,  bloom: { strength: .34, radius: .45, threshold: 1.02 } },
  mid:   { key:'mid',   dpr: 1.5, seg: 48, stars: 2600, belt: 1100, oort: 2200, aniso: 4, solarGran: 1.0, wind: 1300, bloom: { strength: .38, radius: .48, threshold: 1.05 } },
  ultra: { key:'ultra', dpr: 0,   seg: 72, stars: 5000, belt: 1800, oort: 3600, aniso: 8, solarGran: 1.0, wind: 2600, bloom: { strength: .44, radius: .52, threshold: 1.02 } },
};
// 设置不落盘：仅从 URL hash 读取画质档（#q=low|mid|ultra），其余用默认值
let saved = {};
{ const hq = (location.hash.match(/q=(low|mid|ultra)/) || [])[1]; if (hq) saved.q = hq; }
const qualityKey = saved.q && QUALITY[saved.q] ? saved.q : 'mid';
const Q = QUALITY[qualityKey];

function saveSettings(){ /* 设置仅存于本次会话内存，不写入本地存储 */ }

/* ---------------- 常量与工具 ---------------- */
const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);
const START_MS = Date.UTC(2026, 10, 23);
const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const TEX_BASE  = 'https://cdn.jsdelivr.net/gh/jeromeetienne/threex.planets@master/images/';
// 本地 NASA 贴图包（Solar System Scope 2K，源自 NASA/JPL 影像）：CDN 不可达时同图回退
const LOCAL_TEX = Object.fromEntries(
  ['sunmap.jpg','mercurymap.jpg','mercurybump.jpg','venusmap.jpg','earthmap1k.jpg','earthcloudmap.jpg',
   'marsmap1k.jpg','jupitermap.jpg','saturnmap.jpg','uranusmap.jpg','neptunemap.jpg','moonmap1k.jpg']
  .map(f => [f, f])); // 中文注释：本地贴图包与 CDN 同名同图，CDN 不可达时回退
// 银河背景三级加载：SD（快）→ HD（ESO 大图 8MB）→ 备源（jsDelivr 4K）→ 程序化
const MILKY_URL_SD  = 'https://cdn.eso.org/images/screen/eso0932a.jpg';  // ESO/S. Brunier, CC BY 4.0
const MILKY_URL_HD  = 'https://cdn.eso.org/images/large/eso0932a.jpg';
const MILKY_URL_ALT = 'https://cdn.jsdelivr.net/gh/vasturiano/three-globe@master/example/img/night-sky.png';

/* ============ 全局比例系统：轨道拓扑 + 恒星存在感双目标 ============
   旧系统三种函数各自压缩 → 月球轨道穿越金星火星，拓扑崩坏。
   现行方案分两类长度，各用单一幂律（同类内部比值保真）：
   · 轨道/距离（行星轨道、月球轨道、卫星轨道）：f_dist(x)=R⊕·x^0.55
     → 月球轨道严格在金星与地球之间，GEO 在月球内，拓扑正确。
   · 天体半径：f_body(x)=R⊕·x^0.78（比轨道压缩更弱 → 放大天空洞的大小差）
     → 太阳/木星 = 6.0（真实 10，旧系统仅 3.5），太阳显示半径 15.6，
       像一颗真正的恒星；太阳仍远小于水星轨道(60)，不吞没行星。
   若所有半径完全线性（指数 1.0），太阳将达 43.7 单位、逼近水星轨道，
   且海王星轨道需 9400 单位才能同屏——故 0.78 是物理与可读的平衡。
   真实比值与压缩后比值在 ⓘ 说明浮层逐项公开。 */
const AU_IN_RE  = 23481;                 // 1 AU = 149,597,870 km ÷ 6,371 km
const DIST_P    = 0.55;                  // 距离压缩指数（轨道/月球/卫星）
const BODY_Q    = 0.90;                  // 中文注释：半径压缩指数（弱压缩，木星/土星明显大、冰巨次之、类地小而可辨）
const R_EARTH   = 0.4;                   // 地球显示半径（单位）
const fDist     = xRE => R_EARTH * Math.pow(xRE, DIST_P);
const fBody     = xRE => R_EARTH * Math.pow(xRE, BODY_Q);
const bodyR     = rE  => fBody(rE);      // 天体半径
const orbitR    = aAU => fDist(AU_IN_RE * aAU);  // 行星轨道半径（aAU = 天文单位）
const SUN_ART   = 1.5;                   // 太阳艺术放大倍数（在统一比例函数之外，UI 已标注口径）
const SUN_R     = bodyR(109.2) * SUN_ART; // 中文注释：同函数 27.3 ×1.5 ≈ 41.0，仍小于水星轨道 60（巨物感，UI 已标注）
const MOON_DIST = fDist(60.3);           // 384,400 km ÷ 6,371 km = 60.3 R⊕ → 3.81
const GEO_DIST  = fDist(6.6);            // 42,164 km ÷ 6,371 km = 6.6 R⊕ → 1.13
const MOON_INC  = 5.145;
// 日食/月食检测阈值（视觉放大后的阴影角度）
const SOLAR_T = 3.0 * DEG;
const LUNAR_T = 5.0 * DEG;
const GAL_YEAR_DAYS = 2.3e8 * 365.25;     // 一个银河年（约 2.3 亿年，最新测定值）
const GAL_MULT = 2e10;                    // 银河模式时间倍率：默认流速约 0.05 银河年/秒
// 流速对数映射范围：最慢 1 秒/秒（实时，观察人造卫星），最快 4000 天/秒
const SPD_MIN = 1 / 86400;
const SPD_MAX = 4000;
const SUN_GAL_R   = 52;                   // 太阳距银心（万分之一比例）：约 2.6 万光年 / 银盘半径约 5 万光年
const SUN_GAL_TH0 = 3.96;                 // 初始方位角：落在猎户臂（旋臂对数螺旋上）
const ECLIPTIC_GAL_TILT = 60.2 * DEG;     // 黄道面与银道面的真实夹角

function makeRng(seed){ let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
function makeValueNoise(seed){
  const rng = makeRng(seed), P = 256, grid = new Float32Array(P * P);
  for (let i = 0; i < grid.length; i++) grid[i] = rng();
  const g = (x, y) => grid[((y & 255) * P + (x & 255))];
  const sm = t => t * t * (3 - 2 * t);
  function noise(x, y){
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const a = g(xi, yi), b = g(xi + 1, yi), c = g(xi, yi + 1), d = g(xi + 1, yi + 1);
    const u = sm(xf), v = sm(yf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  noise.fbm = (x, y, oct = 4) => {
    let sum = 0, amp = .5, f = 1, tot = 0;
    for (let o = 0; o < oct; o++){ sum += amp * noise(x * f, y * f); tot += amp; amp *= .5; f *= 2.1; }
    return sum / tot;
  };
  return noise;
}
const noise = makeValueNoise(42);
function mix(a, b, t){ return [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t]; }

/* ---------------- 渲染器 / 场景 / 相机 ---------------- */
const stage = document.getElementById('stage');
const scene = new THREE.Scene();                 // 太阳系场景
const galaxyScene = new THREE.Scene();          // 银河系场景（简化模型）
let mode = 'solar';                              // 'solar' | 'galaxy'

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 8000);
camera.position.set(170, 120, 340);   // 中文注释：首屏英雄机位——太阳占据大画面，内行星在旁显小形成尺度压迫

const renderer = new THREE.WebGLRenderer({ antialias:true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Q.dpr === 0 ? Math.min(devicePixelRatio, 2.5) : Q.dpr);
// ACES 电影级色调映射：高光滚降保住太阳暖金层次，曝光 1.12 与 Bloom 阈值配套标定
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08; // 中文注释：接近基准版 1.12，太阳 HDR 增亮后略回落保层次
stage.appendChild(renderer.domElement);

const labelRenderer = new CSS2DRenderer({ element: document.getElementById('labels-root') });
labelRenderer.setSize(innerWidth, innerHeight);
Object.assign(document.getElementById('labels-root').style, { position:'fixed', inset:'0', pointerEvents:'none', zIndex:5 });

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = .06;
controls.minDistance = 1.5;
controls.maxDistance = 1500;

scene.add(new THREE.AmbientLight(0x334466, .12)); // 中文注释：环境光压低，行星明暗界线更锐利、夜面更深
const sunLight = new THREE.PointLight(0xfff2dd, 3.6, 0, 0); // 中文注释：行星受光同步增强，向阳面更亮
scene.add(sunLight);
galaxyScene.add(new THREE.AmbientLight(0x445577, .5));
const galLight = new THREE.PointLight(0xffeecc, 1.6, 0, 0);
galaxyScene.add(galLight);

/* ---------------- 真实贴图加载（失败自动回退） ---------------- */
const texLoader = new THREE.TextureLoader();
texLoader.crossOrigin = 'anonymous';
const maxAniso = renderer.capabilities.getMaxAnisotropy();
// v5：贴图后台静默流式加载，无需进度计数
function texTick(){ /* no-op：加载屏已移除 */ }
function loadTexInto(mat, url, { colorSpace = true, apply } = {}){
  const ok = t => {
    if (colorSpace) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = Math.min(Q.aniso, maxAniso);
    if (apply) apply(t); else mat.map = t;
    mat.needsUpdate = true;
    texTick();
  };
  texLoader.load(url, ok, undefined, () => {
    const lf = LOCAL_TEX[url.split('/').pop()];
    if (lf) texLoader.load('assets/tex/' + lf, ok, undefined, () => texTick());
    else texTick(); /* 两级真实贴图均失败：保留程序化纹理 */
  });
}

/* ---------------- 程序化纹理工厂 ---------------- */
function canvasTexture(w, h, painter){
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  painter(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function rockyTexture(base, dark, light, craters, seed){
  return canvasTexture(512, 256, (ctx, w, h) => {
    const n = makeValueNoise(seed);
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){
      const v = n.fbm(x / 34, y / 34, 5);
      const t = Math.min(1, Math.max(0, (v - .32) * 1.9));
      const c = t < .5 ? mix(base, dark, (0.5 - t) * 2) : mix(base, light, (t - .5) * 2 * .8);
      const i = (y * w + x) * 4;
      img.data[i] = c[0]; img.data[i+1] = c[1]; img.data[i+2] = c[2]; img.data[i+3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const r = makeRng(seed * 7 + 1);
    for (let k = 0; k < craters; k++){
      const cx = r() * w, cy = r() * h, rad = 2 + r() * 9;
      ctx.beginPath(); ctx.arc(cx, cy, rad, 0, TAU);
      ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fill();
      ctx.beginPath(); ctx.arc(cx - rad*.3, cy - rad*.3, rad*.75, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fill();
    }
  });
}
function gasTexture(bands, seed, spot){
  return canvasTexture(512, 256, (ctx, w, h) => {
    const n = makeValueNoise(seed);
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++){
      const fy = y / h;
      const wob = (n.fbm(fy * 22, 7.3, 3) - .5) * .06;
      const idx = Math.min(bands.length - 1, Math.max(0, Math.floor((fy + wob) * bands.length)));
      const c0 = bands[idx], c1 = bands[Math.min(bands.length-1, idx+1)];
      for (let x = 0; x < w; x++){
        const t = (n.fbm(x / 46, y / 46, 4) - .5) * .5 + .5;
        const c = mix(c0, c1, t);
        const i = (y * w + x) * 4;
        img.data[i] = c[0]; img.data[i+1] = c[1]; img.data[i+2] = c[2]; img.data[i+3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    if (spot){
      ctx.save();
      ctx.translate(w*.30, h*.62); ctx.scale(1.6, 1);
      ctx.beginPath(); ctx.arc(0, 0, 12, 0, TAU);
      ctx.fillStyle = 'rgba(178,74,52,.85)'; ctx.fill();
      ctx.beginPath(); ctx.arc(0, 0, 8, 0, TAU);
      ctx.fillStyle = 'rgba(205,102,72,.9)'; ctx.fill();
      ctx.restore();
    }
  });
}
function earthFallbackTexture(){
  return canvasTexture(512, 256, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    const deep = [12, 34, 78], shore = [42, 96, 158];
    const land1 = [56, 108, 62], land2 = [150, 128, 84], ice = [232, 240, 246];
    for (let y = 0; y < h; y++){
      const lat = Math.abs(y / h - .5) * 2;
      for (let x = 0; x < w; x++){
        const u = (x % (w/2)) / 26, v = y / 26;
        const land = noise.fbm(u, v, 5);
        let c;
        if (land > .535){
          const veg = noise.fbm(u * 2 + 9, v * 2, 4);
          c = mix(mix(land1, land2, Math.min(1, veg * 1.05)), land1, .25);
          if (lat > .78) c = mix(c, ice, Math.min(1, (lat - .78) * 5));
        } else {
          c = mix(deep, shore, Math.min(1, (land - .32) * 2.6));
          if (lat > .84) c = mix(c, ice, Math.min(1, (lat - .84) * 6));
        }
        const i = (y * w + x) * 4;
        img.data[i] = c[0]; img.data[i+1] = c[1]; img.data[i+2] = c[2]; img.data[i+3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });
}
function cloudFallbackTexture(){
  return canvasTexture(512, 256, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){
      const v = noise.fbm(x / 30, y / 22, 5);
      const a = Math.max(0, (v - .5) * 2.6) * 255;
      const i = (y * w + x) * 4;
      img.data[i] = 255; img.data[i+1] = 255; img.data[i+2] = 255; img.data[i+3] = Math.min(210, a);
    }
    ctx.putImageData(img, 0, 0);
  });
}
function sunFallbackTexture(){
  return canvasTexture(512, 256, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    const c1 = [255, 236, 170], c2 = [255, 172, 64], c3 = [230, 96, 28];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){
      const v = noise.fbm(x / 24, y / 24, 5);
      const c = v < .5 ? mix(c3, c2, v * 2) : mix(c2, c1, (v - .5) * 2);
      const i = (y * w + x) * 4;
      img.data[i] = c[0]; img.data[i+1] = c[1]; img.data[i+2] = c[2]; img.data[i+3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  });
}
// 细致土星环（回退版）
function detailedRingTexture(){
  return canvasTexture(1024, 8, (ctx, w, h) => {
    const n = makeValueNoise(7);
    const img = ctx.createImageData(w, h);
    for (let x = 0; x < w; x++){
      const t = x / w;
      let a, c;
      if (t < .16){ a = .18 + n.fbm(t*60,0,3)*.15; c = [150,132,108]; }
      else if (t < .52){ a = .8 + n.fbm(t*90,0,4)*.2; c = [226,208,172]; }
      else if (t < .585){ a = .05 + n.fbm(t*50,0,2)*.04; c = [200,190,170]; }
      else if (t < .88){
        a = .62 + n.fbm(t*90,0,4)*.22; c = [214,196,160];
        if (t > .786 && t < .80){ a = .06; }
      }
      else { a = Math.max(0, (1 - t) / .12) * .3; c = [200,186,158]; }
      if (t < .03) a *= t / .03;
      for (let y = 0; y < h; y++){
        const i = (y * w + x) * 4;
        img.data[i] = c[0]; img.data[i+1] = c[1]; img.data[i+2] = c[2]; img.data[i+3] = Math.min(1, a) * 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });
}
// 银河背景（程序化回退）：倾斜银河带 + 星云辉光 + 尘埃带 + 密集星场
function milkyWayFallbackTexture(){
  return canvasTexture(2048, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#020309'; ctx.fillRect(0, 0, w, h);
    const bandY = x => h * .5 + Math.sin(x / w * TAU + 2.3) * h * .21;
    // 星云辉光团
    [[.22,.5],[.45,.7],[.62,.9],[.78,.75],[.9,.45]].forEach(([gx, s]) => {
      const x = gx * w, y = bandY(x), r = s * 240;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(110,105,180,.16)');
      g.addColorStop(.5, 'rgba(60,75,140,.09)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    });
    // 银心暖光
    const cx = .68 * w, cy = bandY(.68 * w);
    const cg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 320);
    cg.addColorStop(0, 'rgba(255,215,160,.26)');
    cg.addColorStop(.4, 'rgba(230,160,110,.12)');
    cg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = cg; ctx.fillRect(cx - 320, cy - 320, 640, 640);
    // 尘埃暗带
    const r0 = makeRng(31);
    for (let k = 0; k < 90; k++){
      const x = r0() * w, y = bandY(x) + (r0() - .5) * 60;
      const rr = 30 + r0() * 90;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
      g.addColorStop(0, 'rgba(2,3,10,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
    // 银河带内密集星场
    const r = makeRng(5);
    for (let k = 0; k < 2600; k++){
      const x = r() * w;
      const y = bandY(x) + (r() + r() + r() - 1.5) * 95;
      const b = .25 + r() * .75;
      const tint = r() < .7 ? '190,200,255' : '255,230,200';
      ctx.fillStyle = `rgba(${tint},${(b * .9).toFixed(2)})`;
      const s = r() < .92 ? 1 : 2;
      ctx.fillRect(x, y, s, s);
    }
    // 全天散布星
    for (let k = 0; k < 1500; k++){
      const x = r() * w, y = r() * h;
      ctx.fillStyle = `rgba(210,220,255,${(.15 + r() * .5).toFixed(2)})`;
      ctx.fillRect(x, y, 1, 1);
    }
  });
}
function glowTexture(inner, outer){
  return canvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w/2, h/2, 0, w/2, h/2, w/2);
    g.addColorStop(0, inner); g.addColorStop(.4, outer); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}

// 中文注释：圆形柔边星点纹理——所有 PointsMaterial 共用，禁止方形点
const roundStarTex = canvasTexture(64, 64, (ctx, w, h) => {
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
});

/* ---------------- 天体数据（真实天文参数） ---------------- */
const BODIES = [
  { key:'mercury', name:'水星 Mercury', rE:0.383, a:0.3871, e:0.2056, i:7.00, node:48.33, peri:77.46, L0:252.25, T:87.969, rot:1407.6, tilt:0.034,
    color:0x9b938c, tex:'mercurymap.jpg', bump:'mercurybump.jpg', tag:'距太阳最近的行星',
    facts:{ '距太阳（半长轴）':'5,790 万 km（0.39 AU）','公转周期':'87.97 天','自转周期':'58.65 天','半径':'2,440 km','轨道偏心率':'0.206（八大行星中最大）','卫星':'0 颗' },
    desc:'水星的轨道偏心率是八大行星中最大的——观察它的轨道线可以明显看到<b>椭圆</b>：近日点约 4,600 万 km，远日点约 6,980 万 km，差了 50%。加上开普勒第二定律，水星在近日点附近<b>明显加速</b>。它的自转与公转形成 3:2 自旋轨道共振：自转三圈 = 公转两圈。' },
  { key:'venus', name:'金星 Venus', rE:0.949, a:0.7233, e:0.0068, i:3.39, node:76.68, peri:131.53, L0:181.98, T:224.70, rot:-5832.5, tilt:177.4,
    color:0xe6c47f, tex:'venusmap.jpg', tag:'逆向自转的"炼狱"',
    facts:{ '距太阳（半长轴）':'1.082 亿 km（0.72 AU）','公转周期':'224.7 天','自转周期':'−243 天（逆向自转）','半径':'6,052 km','表面温度':'约 465 °C','卫星':'0 颗' },
    desc:'金星的自转轴倾角达 <b>177.4°</b>——几乎是"倒立"的，因此从太阳系北极看它呈<b>逆向自转</b>。它自转一圈 243 天，比公转一圈 224.7 天还长，即<b>"一天比一年长"</b>。浓密的二氧化碳大气造成极端温室效应，表面温度比水星还高。' },
  { key:'earth', name:'地球 Earth', rE:1, a:1.0000, e:0.0167, i:0.00, node:-11.26, peri:102.94, L0:100.46, T:365.256, rot:23.934, tilt:23.44,
    color:0x3f78c8, tex:'earthmap1k.jpg', tag:'我们的一切', hasSats:true,
    facts:{ '距太阳（半长轴）':'1.496 亿 km（1 AU）','公转周期':'365.26 天（恒星年）','自转周期':'23 时 56 分（恒星日）','半径':'6,371 km','自转轴倾角':'23.44°','公转平均速度':'29.8 km/s','卫星':'月球 + 人造卫星 4 件（画面中）' },
    desc:'<b>公转 = 一年（365.26 天）。</b>本模拟中所有周期均为<b>真实时间比例</b>。<br><b>自转 = 昼夜（23 时 56 分）。</b>面向太阳的半球是白天，背向的是黑夜，明暗分界线就是<b>晨昏线</b>。<br><b>四季的真正成因：</b>地轴倾斜 23.44° 且方向在空间中固定，公转中太阳直射点在南北回归线间摆动——<span class="em">晨昏线与地轴的夹角在一年中不断变化</span>。<br><b>日食：</b>当月球恰好运行到太阳与地球之间（朔月且近交点），它的本影会扫过地球向阳面——点击左侧"日食演示"可直接跳到下一次日食观看。' },
  { key:'mars', name:'火星 Mars', rE:0.532, a:1.5237, e:0.0934, i:1.85, node:49.56, peri:336.04, L0:355.45, T:686.980, rot:24.623, tilt:25.19,
    color:0xc1593a, tex:'marsmap1k.jpg', tag:'红色行星',
    facts:{ '距太阳（半长轴）':'2.279 亿 km（1.52 AU）','公转周期':'687 天','自转周期':'24 时 37 分','半径':'3,390 km','卫星':'2 颗（火卫一、火卫二）' },
    desc:'火星一年约 687 天、自转 24.6 小时，都与地球接近，同样有四季（每个季节约长一倍）。地球与火星每约 26 个月"会合"一次——这是火星探测器发射窗口的由来。' },
  { key:'jupiter', name:'木星 Jupiter', rE:10.97, a:5.2026, e:0.0484, i:1.30, node:100.47, peri:14.73, L0:34.40, T:4332.59, rot:9.925, tilt:3.13,
    color:0xd8b28a, tex:'jupitermap.jpg', tag:'行星之王', moonDefs:'jupiter',
    facts:{ '距太阳（半长轴）':'7.785 亿 km（5.20 AU）','公转周期':'11.86 年','自转周期':'9 时 56 分（最快）','半径':'69,911 km','质量':'地球的 318 倍','已知卫星':'95+ 颗（画面中 4 颗伽利略卫星）' },
    desc:'木星质量占行星总质量的 70% 以上。自转不到 10 小时一圈，高速自转把它压扁成椭球、大气条纹拉成平行带。<b>伽利略卫星</b>1610 年的发现是推翻"地心说"的关键证据之一。' },
  { key:'saturn', name:'土星 Saturn', rE:9.14, a:9.5371, e:0.0542, i:2.49, node:113.66, peri:92.60, L0:49.95, T:10759.2, rot:10.656, tilt:26.73,
    color:0xe0cb96, tex:'saturnmap.jpg', tag:'指环王', moonDefs:'saturn',
    facts:{ '距太阳（半长轴）':'14.34 亿 km（9.54 AU）','公转周期':'29.4 年','自转周期':'10 时 39 分','半径':'58,232 km','环系宽度':'约 28 万 km','已知卫星':'146+ 颗（画面中土卫二、土卫六）' },
    desc:'土星环使用真实卡西尼探测器影像配色：暗淡的<b>C 环</b> → 最亮最密的<b>B 环</b> → <b>卡西尼缝</b> → <b>A 环</b>（含<b>恩克缝</b>）。土星轴倾角 26.7°，随 29.4 年公转，环相对太阳的角度不断变化。' },
  { key:'uranus', name:'天王星 Uranus', rE:3.981, a:19.191, e:0.0472, i:0.77, node:74.02, peri:170.95, L0:313.23, T:30688.5, rot:-17.24, tilt:97.77,
    color:0x9fd6de, tex:'uranusmap.jpg', tag:'"躺着"公转的行星',
    facts:{ '距太阳（半长轴）':'28.71 亿 km（19.19 AU）','公转周期':'84 年','自转周期':'−17 时 14 分（逆向）','半径':'25,362 km','自转轴倾角':'97.77°','卫星':'28 颗' },
    desc:'天王星的自转轴几乎<b>躺倒在轨道面上</b>（97.77°，可能源于早期一次巨型撞击）。每个极点连续 42 年极昼、随后 42 年极夜。注意画面中那道细环——环看起来是<b>竖着</b>绕行星的。' },
  { key:'neptune', name:'海王星 Neptune', rE:3.865, a:30.069, e:0.0086, i:1.77, node:131.78, peri:44.97, L0:304.88, T:60182, rot:16.11, tilt:28.32,
    color:0x4f7fd8, tex:'neptunemap.jpg', tag:'风暴之洋',
    facts:{ '距太阳（半长轴）':'44.95 亿 km（30.07 AU）','公转周期':'164.8 年','自转周期':'16 时 07 分','半径':'24,622 km','最大风速':'约 2,100 km/h','卫星':'16 颗' },
    desc:'海王星是离太阳最远的行星，公转一圈需 164.8 年。虽然接收的太阳辐射只有地球的 0.1%，它却拥有太阳系<b>最快的风</b>。' },
  { key:'pluto', name:'冥王星 Pluto', rE:0.1865, a:39.482, e:0.2488, i:17.16, node:110.30, peri:224.07, L0:238.93, T:90560, rot:-153.3, tilt:122.5,
    color:0xc9b295, tex:'plutomap1k.jpg', tag:'矮行星 · 柯伊伯带', dwarf:true,
    facts:{ '距太阳（半长轴）':'59 亿 km（39.5 AU）','公转周期':'248 年','轨道偏心率':'0.249','轨道倾角':'17.2°（轨道线明显倾斜）','半径':'1,188 km','地位':'2006 年重分类为矮行星' },
    desc:'冥王星的轨道又扁又斜：近日点甚至<b>深入海王星轨道内侧</b>——1979–1999 年间它比海王星离太阳更近。2006 年国际天文学联合会将其重分类为矮行星。表面著名的"心形"区域是氮冰平原，它与卫星卡戎互绕、彼此潮汐锁定。' },
  { key:'ceres', name:'谷神星 Ceres', rE:0.0738, a:2.766, e:0.076, i:10.59, node:80.3, peri:154.0, L0:100.0, T:1682, rot:9.07, tilt:4,
    color:0x8c8478, tex:null, tag:'矮行星 · 小行星带', dwarf:true,
    facts:{ '位置':'小行星带（火星与木星之间）','直径':'940 km（带内最大天体）','质量':'约占整个小行星带的 1/3','公转周期':'4.6 年','发现':'1801 年','地位':'距太阳最近的矮行星' },
    desc:'谷神星是小行星带中最大的天体，占整个带质量的约三分之一。奥卡托撞击坑内的亮斑是反射光的盐类沉积。<span class="em">（轨道根数为近似值）</span>' },
];

const SUN_INFO = {
  key:'sun', name:'太阳 Sun', tag:'系统唯一的恒星与光源',
  facts:{ '质量':'占太阳系总质量的 99.86%','半径':'696,000 km（地球的 109 倍）','表面温度':'约 5,500 °C','核心温度':'约 1,500 万 °C','光谱型':'G2V 黄矮星','年龄':'约 46 亿年' },
  desc:'画面中太阳在统一比例函数的基础上再 <b>×1.5 艺术放大</b>以凸显恒星的体量压迫感（口径见比例说明），行星间相对比例不受影响。太阳占太阳系总质量的 <b>99.86%</b>。画面贴图来自真实太阳表面影像。太阳正带着整个太阳系以约 220 km/s 绕银河系中心公转——点击左上"银河系模式"观看这个尺度放大千万亿倍的宏大运动。' };

const MOON_INFO = {
  key:'moon', name:'月球 Moon', tag:'地球唯一的天然卫星',
  facts:{ '距地球（半长轴）':'38.44 万 km','公转周期（恒星月）':'27.32 天','自转':'潮汐锁定（始终同一面朝地）','半径':'1,737 km（地球的 27%）','轨道倾角（对黄道面）':'5.1°','质量':'地球的 1.2%' },
  desc:'<b>潮汐锁定：</b>月球自转 = 公转（27.32 天），<b>永远同一面朝向地球</b>。<b>月相成因：</b>月球被太阳照亮的部分随绕地方位变化，形成新月→满月循环（29.5 天朔望月）。<b>日食与月食：</b>因为月轨道倾角 5.1°，大多数朔月/望月时阴影都会错过地球——只有当月球恰好在<b>交点</b>附近时才会发生日食或月食，这正是"食季"每年只有两次的原因。' };

const SAT_INFO = {
  iss: { name:'国际空间站 ISS', tag:'近地轨道 · 16 国合作',
    facts:{ '轨道高度':'约 400 km','轨道周期':'92.7 分钟','轨道速度':'7.66 km/s','轨道倾角':'51.6°','尺寸':'109 m × 73 m','首舱发射':'1998 年' },
    desc:'人类历史上最大的航天器，自 2000 年起持续有人驻留。它每 92.7 分钟绕地球一圈——一天看 <b>16 次日出</b>。画面中为真实周期（在较高时间流速下它会快速掠过）。' },
  css: { name:'中国空间站 天宫', tag:'近地轨道 · 国家级太空实验室',
    facts:{ '轨道高度':'约 390 km','轨道周期':'约 92 分钟','轨道倾角':'41.5°','构型':'三舱 T 字（天和/问天/梦天）','首舱发射':'2021 年','驻留':'常态 3 人乘组' },
    desc:'中国自主建造的载人空间站，2022 年完成 T 字基本构型。轨道倾角 41.5° 与国际空间站（51.6°）明显不同——倾角决定了飞越的地面纬度范围。' },
  hst: { name:'哈勃空间望远镜 HST', tag:'近地轨道 · 光学天文旗舰',
    facts:{ '轨道高度':'约 540 km','轨道周期':'95 分钟','发射':'1990 年','主镜口径':'2.4 m','观测波段':'紫外/光学/近红外','著名成果':'深空场、哈勃常数精测' },
    desc:'在大气之上观测宇宙，30 余年彻底改变了人类对宇宙的认知。画面中它与两座空间站的轨道面各不相同，可直观理解"轨道倾角"。' },
  beidou: { name:'北斗三号（静止轨道卫星）', tag:'地球静止轨道 GEO · 35,786 km',
    facts:{ '轨道高度':'35,786 km','轨道周期':'23 时 56 分（恒星日）','轨道特性':'与地球自转同步 → 相对地面静止','轨道倾角':'0°（赤道面）','星座':'北斗三号全球组网（2020）','用途':'导航定位、短报文通信' },
    desc:'这颗卫星与地球<b>自转完全同步</b>，始终"悬停"在赤道同一地点上空——<b>地球静止轨道</b>的原理（画面中可验证它不飘走）。' },
};

const MOON_DEFS = {
  jupiter: [
    { key:'io', name:'木卫一 Io', rE:0.286, dist:5.4, period:1.769, proc:[[224,196,88],[168,120,44],[240,224,150]], craters:18,
      facts:{ '半径':'1,821 km','公转周期':'1.77 天','特征':'400+ 座活火山','已知':'太阳系火山活动最剧烈的天体' },
      desc:'木星与其他伽利略卫星的引力拉锯不断揉捏它的内部（潮汐加热），硫磺火山把表面染成黄橙色。' },
    { key:'europa', name:'木卫二 Europa', rE:0.245, dist:7.0, period:3.551, proc:[[222,214,200],[168,150,140],[240,236,228]], craters:5,
      facts:{ '半径':'1,561 km','公转周期':'3.55 天','特征':'冰壳下的全球液态海洋','地位':'地外生命最热门候选地之一' },
      desc:'冰壳之下是被潮汐加热维持的<b>全球性液态海洋</b>——水量约为地球海洋的两倍。' },
    { key:'ganymede', name:'木卫三 Ganymede', rE:0.413, dist:9.1, period:7.155, proc:[[150,138,126],[92,82,74],[200,192,182]], craters:40,
      facts:{ '半径':'2,634 km','公转周期':'7.15 天','地位':'太阳系最大的卫星（比水星还大）','特技':'唯一拥有自身磁场的卫星' },
      desc:'太阳系<b>最大的卫星</b>，也是唯一拥有<b>自身磁场</b>的卫星。' },
    { key:'callisto', name:'木卫四 Callisto', rE:0.378, dist:11.9, period:16.689, proc:[[118,104,92],[64,56,50],[180,170,158]], craters:90,
      facts:{ '半径':'2,410 km','公转周期':'16.69 天','特征':'太阳系陨石坑最密集的天体','意义':'40 亿年未变的古老表面' },
      desc:'表面<b>40 亿年几乎没有变化</b>——陨石坑密到互相重叠。' },
  ],
  saturn: [
    { key:'enceladus', name:'土卫二 Enceladus', rE:0.0395, dist:8.7, period:1.370, proc:[[235,240,244],[200,212,222],[250,252,255]], craters:4,
      facts:{ '半径':'252 km','公转周期':'1.37 天','特征':'南极"虎纹"裂缝喷出水冰羽流','意义':'羽流成分证实冰下海洋' },
      desc:'南极的"虎纹"裂缝向太空<b>喷出水冰羽流</b>，甚至供养了土星的 E 环。' },
    { key:'titan', name:'土卫六 Titan', rE:0.404, dist:11.6, period:15.945, proc:'titan',
      facts:{ '半径':'2,575 km（比水星还大）','公转周期':'15.95 天','大气':'浓密氮气大气（气压为地球 1.5 倍）','奇观':'甲烷湖泊与甲烷雨','着陆':'2005 年惠更斯探测器' },
      desc:'唯一拥有<b>浓密大气</b>的卫星，表面有<b>甲烷湖泊与甲烷雨</b>——被称为"原始地球的冰冻版本"。' },
  ],
};

const GALAXY_INFO = {
  key:'galaxy', name:'太阳系在银河系', tag:'棒旋星系全景 · 太阳系在此尺度不可见',
  facts:{ '距银心':'约 2.6 万光年','公转速度':'约 230 km/s（平坦自转曲线）','周期（银河年）':'约 2.3 亿年','当前位置':'猎户臂（本地泡）','已绕行':'约 20 圈（46 亿年）','尺度比':'太阳系直径约 2 光年 vs 银河约 10 万光年 ≈ 1:50000','黄道倾角':'相对银道面约 60.2°' },
  desc:'太阳并不是静止的——它带着整个太阳系（包括最外围的奥尔特云）以约 <b>230 km/s</b> 绕银河系中心运行，中心是约 <b>430 万倍太阳质量</b>的超大质量黑洞<b>人马座 A*</b>。因为银河系的自转曲线是<b>平坦的</b>（外围恒星速度几乎不衰减），太阳的绕行接近匀速，转一圈约 <b>2.3 亿年</b>，称为一个"银河年"；太阳系诞生至今只绕了约 20 圈。<br>银河系直径约 <b>10 万光年</b>，太阳系（至奥尔特云外缘约 2 光年）在此尺度下<b>真实比例完全不可见</b>，画面中只以光点标记太阳位置。旋臂是<b>密度波</b>结构：恒星在其中穿行而非刚性旋转。黄道面相对银道面的真实倾角约 60.2°。' };

/* ---------------- 开普勒轨道 ---------------- */
function keplerScenePos(b, days, target){
  const M = ((b.L0 - b.peri) * DEG) + TAU * days / b.T;
  let E = M;
  for (let k = 0; k < 6; k++) E -= (E - b.e * Math.sin(E) - M) / (1 - b.e * Math.cos(E));
  const xv = Math.cos(E) - b.e, yv = Math.sqrt(1 - b.e * b.e) * Math.sin(E);
  const nu = Math.atan2(yv, xv);
  const rAU = b.a * (1 - b.e * Math.cos(E));
  const rS = orbitR(rAU);
  const w = (b.peri - b.node) * DEG, O = b.node * DEG, inc = b.i * DEG;
  const cO = Math.cos(O), sO = Math.sin(O), cv = Math.cos(w + nu), sv = Math.sin(w + nu), ci = Math.cos(inc), si = Math.sin(inc);
  const xh = cO * cv - sO * sv * ci, yh = sO * cv + cO * sv * ci, zh = sv * si;
  return target.set(xh * rS, zh * rS, -yh * rS);
}
// 月球本地位置（与场景中 moonOrbitGroup 旋转严格一致）
function moonLocalPos(days, out){
  const ma = TAU * days / 27.322;
  const si = Math.sin(MOON_INC * DEG), ci = Math.cos(MOON_INC * DEG);
  return out.set(Math.cos(ma) * MOON_DIST, Math.sin(ma) * MOON_DIST * si, -Math.sin(ma) * MOON_DIST * ci);
}

