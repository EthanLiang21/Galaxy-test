// @ts-nocheck
/* 中文注释：由旧单文件拆分的遗留模块（共享全局作用域，勿单独改名导出）。 */

/* ---------------- 太阳：着色器建模（学习 Solar Atlas 手法） ----------------
   表面：真实 sunmap 贴图 + 双层 fbm 米粒组织动画 + 临边昏暗；驱动 Bloom 发光
   色球层：菲涅尔边缘 + 针状体扰动；日冕：外层散射壳 */
/* GLSL 噪声库：值噪声 / fbm / 细胞噪声（Worley）。
   细胞噪声用于太阳米粒组织——真实米粒是对流胞元（暗边界+亮中心），不是云雾。 */
const GLSL_NOISE3 = `
float hash3(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453123); }
vec3 hash33(vec3 p){
  p = vec3(dot(p,vec3(127.1,311.7,74.7)), dot(p,vec3(269.5,183.3,246.1)), dot(p,vec3(113.5,271.9,124.6)));
  return fract(sin(p) * 43758.5453);
}
float vnoise3(vec3 p){
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash3(i), b = hash3(i + vec3(1,0,0)), c = hash3(i + vec3(0,1,0)), d = hash3(i + vec3(1,1,0));
  float e = hash3(i + vec3(0,0,1)), g = hash3(i + vec3(1,0,1)), h = hash3(i + vec3(0,1,1)), k = hash3(i + vec3(1,1,1));
  return mix(mix(mix(a,b,f.x), mix(c,d,f.x), f.y), mix(mix(e,g,f.x), mix(h,k,f.x), f.y), f.z);
}
float fbm3(vec3 p){
  float s = 0.0, amp = 0.5;
  for (int o = 0; o < 5; o++){ s += amp * vnoise3(p); amp *= 0.5; p *= 2.13; }
  return s;
}
// Worley：返回到最近特征点的距离；细胞边界处距离大 → 用来做米粒暗边
float worley(vec3 p){
  vec3 ip = floor(p), fp = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for(int z=-1; z<=1; z++) for(int y=-1; y<=1; y++) for(int x=-1; x<=1; x++){
    vec3 g = vec3(float(x),float(y),float(z));
    vec3 o = hash33(ip + g);
    float d = length(g + o - fp);
    if(d < d1){ d2 = d1; d1 = d; } else if(d < d2){ d2 = d; }
  }
  return d2 - d1;  // 边界处≈0，胞心处大
}`;
const SUN_VERT = `
varying vec2 vUv; varying vec3 vN; varying vec3 vPosW;
void main(){
  vUv = uv;
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPosW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
/* ===== 太阳物理建模（严谨版）=====
   光球 5778K：黄白色黑体连续谱 + 米粒对流胞元（Worley 暗边亮心）+ 黑子（~4000K）
   + 临边昏暗 I(μ)/I(1)=1-u(1-μ)-v(1-μ)² (u=.47,v=.23 @550nm)
   色球 ~2000km：Hα 粉红薄层 + 针状体细丝（极薄，非粗环）
   日冕 1-3 MK：白光 K 冕（自由电子 Thomson 散射，光谱=光球→白色）
   + F 冕黄白尘埃；赤道 streamer（闭合场羽毛）+ 极区 plume（开放场射线）+ 冕洞（暗区）
   亮度径向陡降 r^-6→r^-2.5；无任何橘色径向 sprite 假光晕。 */
const sunUniforms = {
  uTime: { value: 0 },
  uMap:  { value: sunFallbackTexture() },
  uGran: { value: Q.solarGran },   // 米粒组织强度（画质档可调）
};
const sunGroup = new THREE.Group();
const sunMesh = new THREE.Mesh(
  new THREE.SphereGeometry(SUN_R, Q.seg, Q.seg),
  new THREE.ShaderMaterial({
    uniforms: sunUniforms,
    vertexShader: SUN_VERT,
    fragmentShader: `
      uniform float uTime; uniform sampler2D uMap; uniform float uGran;
      varying vec2 vUv; varying vec3 vN; varying vec3 vPosW;
      ${GLSL_NOISE3}
      void main(){
        vec3 S = normalize(vPosW);                 // 球面方向（纹理空间稳定）
        vec3 base = texture2D(uMap, vUv).rgb;      // NASA SDO/SOHO 太阳真实影像
        // 米粒组织：Worley 对流胞元，暗边界亮中心；降低对比避免"砂纸感"
        float cell = worley(S * 38.0 + vec3(uTime*0.02, uTime*0.014, 0.0));
        float cell2 = worley(S * 78.0 - vec3(0.0, uTime*0.03, uTime*0.012));
        float gran = smoothstep(0.04, 0.46, cell) * 0.68 + smoothstep(0.03, 0.38, cell2) * 0.32;
        // 黑子：仅贴图中最暗的核心（真实黑子）+ 低频噪声补足，避免把米粒暗巷误判成斑块
        float spotN = fbm3(S * 3.6 + vec3(0.0, uTime*0.004, 0.0));
        float noiseSpot = smoothstep(0.72, 0.78, spotN) * (1.0 - smoothstep(0.82, 0.88, spotN));
        float texSpot = 1.0 - smoothstep(0.13, 0.30, dot(base, vec3(0.333)));
        float spot = max(texSpot * 0.55, noiseSpot * 0.6);
        // 光球色温：5778K 炽热黄白（真实太空影像呈暖金白，非灰白）；贴图明暗只作微调，避免斑驳
        float texLum = dot(base, vec3(0.299, 0.587, 0.114));
        vec3 col = vec3(1.0, 0.52, 0.17) * (0.82 + 0.30 * texLum); // 中文注释：色温加深，避免 ACES 后整盘发白
        col *= (0.88 + 0.24 * gran * uGran); // 中文注释：米粒对比增强，近景可辨对流胞元       // 米粒柔和起伏（发光的等离子体，不是固体颗粒）
        col = mix(col, vec3(0.34, 0.15, 0.05), spot * 0.85);
        // 临边昏暗 I(μ)/I(1)=1-u(1-μ)-v(1-μ)²，u=.47 v=.23 @550nm
        vec3 V = normalize(cameraPosition - vPosW);
        float mu = clamp(dot(normalize(vN), V), 0.0, 1.0);
        float x = 1.0 - mu;
        float limb = 1.0 - 0.47*x - 0.23*x*x;
        col *= limb;
        // 临边色温红移：边缘更橙红（真实：短波临边昏暗更强）
        col *= mix(vec3(1.0), vec3(1.0, 0.86, 0.68), x*x*0.7);
        // HDR 光球：亮度 2.5（超过 Bloom 阈值 1.25）→ 核心炽白、边缘暖金，
        // 经 Reinhard 映射后仍保留亮度层次；辉光层叠加暖金 PSF 翼，形成发光恒星观感
        gl_FragColor = vec4(col * 1.48, 1.0); // 中文注释：HDR 亮度下调，保留暖金层次而非过曝白盘
      }`
  })
);
texLoader.load(TEX_BASE + 'sunmap.jpg', t => {
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(Q.aniso, maxAniso);
  sunUniforms.uMap.value = t;
}, undefined, () => texLoader.load('assets/tex/sun-fallback.jpg', t => {
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(Q.aniso, maxAniso);
  sunUniforms.uMap.value = t;
}, undefined, ()=>{}));
sunGroup.add(sunMesh);

// 色球：Hα 656nm 粉红，厚度仅约 2000km（≈0.003 R☉）→ 极薄边缘 + 针状体细丝
const chromoUniforms = { uTime: { value: 0 } };
const chromoMesh = new THREE.Mesh(
  new THREE.SphereGeometry(SUN_R * 1.012, Q.seg, Q.seg),
  new THREE.ShaderMaterial({
    uniforms: chromoUniforms,
    transparent:true, blending: THREE.AdditiveBlending, depthWrite:false,
    vertexShader: SUN_VERT,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vN; varying vec3 vPosW;
      ${GLSL_NOISE3}
      void main(){
        vec3 S = normalize(vPosW);
        vec3 N = normalize(vN);
        vec3 V = normalize(cameraPosition - vPosW);
        float mu = abs(dot(N, V));
        float rim = pow(1.0 - mu, 10.0);                 // 极薄，只在临边可见
        float spic = fbm3(S * 22.0 + vec3(0.0, uTime * 0.12, 0.0));
        float filaments = smoothstep(0.45, 0.8, spic);   // 针状体细丝
        vec3 hAlpha = vec3(1.0, 0.34, 0.42);             // Hα 粉红
        gl_FragColor = vec4(hAlpha * rim * (0.45 + 0.55*filaments), rim);
      }`
  })
);
sunGroup.add(chromoMesh);

/* 日冕：面向相机的圆盘 shader，逐片元积分视线上的 Thomson 散射电子密度。
   物理依据：K 冕 = 自由电子散射光球连续谱（光谱同光球 → 白色）；
   电子密度 n_e(r) ~ r^-6（内冕）→ r^-2.5（中冕，Baumbach 经验式）；
   视线积分使边缘（impact parameter 小）显著增亮 → 日冕呈环状而非实心球；
   磁结构调制：赤道 streamer（扁长羽毛）、极区 plume（细直射线）、冕洞（暗区）。
   单个 quad 完成（替代多层球壳）：性能更优、形态可控、无假橘色光晕。 */
const coronaUniforms = { uTime: { value: 0 }, uDensity: { value: 1 } };
const coronaVert = `
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const coronaMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(SUN_R * 5.2, SUN_R * 5.2),
  new THREE.ShaderMaterial({
    uniforms: coronaUniforms, transparent:true,
    blending: THREE.AdditiveBlending, depthWrite:false, depthTest:false,
    vertexShader: coronaVert,
    fragmentShader: `
      uniform float uTime; uniform float uDensity;
      varying vec2 vUv;
      ${GLSL_NOISE3}
      void main(){
        // 圆盘坐标：p = 相对太阳中心的屏幕偏移，单位=太阳半径（1.0 为光球边缘）
        vec2 p = (vUv - 0.5) * 5.2;
        float r = length(p);
        if(r < 0.985 || r > 2.6) discard;               // 光球内部与过远处不画
        float ang = atan(p.y, p.x);                      // 方位角
        float h = p.y / r;                               // sin(纬度)
        float lat = abs(h);
        // Baumbach/K 冕径向亮度：内冕 r^-6 陡降，中冕 r^-2.5 缓降（真实观测拟合）
        float inner = 1.8 * pow(r, -7.0);
        float outer = 0.09 * pow(r, -2.6);
        float radial = inner + outer;
        // 边缘增亮：视线积分路径 ∝ 1/sqrt(1-(R/r)²)；内冕紧贴光球处最亮
        float limbBoost = 1.0 + 1.8 * exp(-(r - 1.0) * 5.0);
        // 赤道 streamer：连续扁长羽毛（真实冕流是宽大扇形，非等间距尖刺）
        float eqBelt = exp(-pow(lat / 0.26, 2.0));
        float eqStr = fbm3(vec3(cos(ang)*5.0, sin(ang)*5.0, uTime*0.008));
        // 冕流细丝：噪声调制的宽扇形（避免规则正弦尖刺）
        float rays = pow(0.45 + 0.55*fbm3(vec3(cos(ang)*9.0, sin(ang)*9.0, uTime*0.01)), 2.0);
        float streamer = eqBelt * (0.5 + 0.75*eqStr + 0.55*rays);
        // 极羽：两极细直射线（开放场线），用不规则噪声打散周期性
        float polar = smoothstep(0.80, 0.98, lat) * (0.25 + 0.85*pow(fbm3(vec3(cos(ang)*18.0, sin(ang)*18.0, uTime*0.006)), 1.6));
        float structure = 0.22 + streamer * 0.9 + polar * 0.7;
        // 冕洞：两极局地低密度（fast solar wind source）
        float hole = smoothstep(0.85, 0.99, lat) * smoothstep(0.45, 0.72, fbm3(vec3(cos(ang)*3.0, sin(ang)*3.0, 7.0)));
        structure *= 1.0 - 0.65 * hole;
        // K 冕白（电子散射）；F 冕（尘埃，r>2.3R☉ 主导）暖白
        float fMix = smoothstep(2.0, 3.2, r) * 0.45;
        vec3 col = mix(vec3(1.0, 0.995, 0.985), vec3(1.0, 0.955, 0.88), fMix);
        // 亮度映射：真实面亮度 ~1e-6 光球；此处按视觉可读压缩（ⓘ 标注为视觉增强）
        float I = radial * limbBoost * structure * uDensity * 0.62;
        I = pow(I, 0.73);                                 // 动态范围压缩：内冕亮、外冕柔和可见
        I *= smoothstep(2.6, 2.05, r);                    // 外缘柔和淡出，避免硬裁剪
        I = min(I, 0.9);                                  // 封顶略低于 Bloom 阈值
        gl_FragColor = vec4(col * I, I);
      }`
  })
);
coronaMesh.renderOrder = -1;   // 先画日冕，光球随后覆盖
sunGroup.add(coronaMesh);
// billboard：始终面向相机（日冕是视线积分投影，不应随自转旋转）
coronaMesh.onBeforeRender = function(renderer, scene, camera){
  camera.getWorldQuaternion(this.quaternion);
};

/* 恒星光晕层：模拟相机/人眼对强光源的 PSF 散射翼（不是假橘色 sprite）。
   三层结构：紧贴光球的炽白内缘 + 暖金主晕 + 大尺度柔光翼（模拟镜头散射）。
   放在光球之后叠加（renderOrder=2），Additive 混合让边缘自然外溢；
   峰值受控在 Bloom 阈值以下，不淹没米粒/黑子细节。 */
const haloShell = new THREE.Mesh(
  new THREE.PlaneGeometry(SUN_R * 3.8, SUN_R * 3.8),
  new THREE.ShaderMaterial({
    uniforms: { uTime: coronaUniforms.uTime },
    transparent:true, blending: THREE.AdditiveBlending, depthWrite:false, depthTest:false,
    vertexShader: coronaVert,
    fragmentShader: `
      uniform float uTime; varying vec2 vUv;
      ${GLSL_NOISE3}
      void main(){
        vec2 p = (vUv - 0.5) * 3.8;
        float r = length(p);
        if(r < 0.97 || r > 1.9) discard;              // 1.0–1.9 R☉，覆盖内冕并向外柔和过渡
        // 方位不规则调制：真实散射辉光受日冕结构影响，绝不是正圆环
        float ang = atan(p.y, p.x);
        float azim = 0.72 + 0.55 * fbm3(vec3(cos(ang)*3.1, sin(ang)*3.1, uTime*0.01));
        // ① 炽白内缘：贴光球边界，峰值受控且衰减展宽，柔和淡入避免硬边
        float edgeFade = smoothstep(0.97, 1.01, r);    // 从 0 平滑升到 1，消除硬圆环
        float inner = 0.30 * exp(-(r - 1.0) * 15.0);
        // ② 暖金主晕：中距离主导辉光（幂律衰减）
        float mainGlow = 0.36 * pow(r, -3.4);
        // ③ 柔光翼：大尺度极低亮度散射
        float wing = 0.10 * pow(r, -1.9);
        float glow = (inner + mainGlow + wing) * smoothstep(1.9, 1.45, r) * edgeFade * azim;
        // Additive 下控制总量不过饱和：强暖金（G/B 显著低于 R）
        vec3 color = vec3(1.0, 0.72, 0.36);
        gl_FragColor = vec4(color * glow, glow);
      }`
  })
);
haloShell.renderOrder = 2;
haloShell.onBeforeRender = function(renderer, scene, camera){ camera.getWorldQuaternion(this.quaternion); };
sunGroup.add(haloShell);

scene.add(sunGroup);

