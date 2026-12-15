# 太阳系 3D 交互模拟 · 测试版工程说明

<!-- 中文注释：本文件为测试版工程说明，可随版本更新增删章节。 -->

在线测试版：https://ethanliang21.github.io/Galaxy-test/test.html
原版 `index.html`（beta0.5）保留不动；本工程产物入口为 `test.html`，用户确认转正式版前只更新测试版。

## 工程形态

- Vite 5 + TypeScript 5 + Three.js 0.160（npm 锁定版本）+ GLSL 自定义着色器
- 源码：`src/main.ts`（入口装配）、`src/legacy/*.ts`（由旧单文件拆分的场景模块：
  core 比例/渲染器/贴图、sun 太阳物理着色、planets 行星系统、galaxy 银河全景、
  post-ui 后期与 UI、mode-loop 模式切换与主循环、enhance 增强层）、`src/styles/main.css`
- 贴图：`public/assets/tex/` 本地真实影像贴图包（NASA/JPL 公开影像经 threex.planets 整理），
  运行时 CDN 主源加载、失败自动回退本地同图；银河背景 ESO 全景三级加载+本地回退
- 构建：`npm run build` → `dist/test.html` + `dist/assets/`，相对路径，可部署 GitHub Pages 任意子路径；
  仓库根目录的 `test.html` + `assets/` 即构建产物副本（Pages 直接托管）

## 本地开发

```bash
npm install
npm run dev      # 开发服务器
npm run build    # 构建到 dist/
node verify.mjs  # 无头 Chromium 截图验证（首屏/太阳/地球/银河/移动端）
```

## 比例与物理口径

- 轨道/距离：单一幂律 f_dist(x)=R⊕·x^0.55；天体半径：f_body(x)=R⊕·x^0.78；
  同类内部比值保真，拓扑正确（月球轨道在金星与地球之间）
- 半径压缩指数 0.90：木星/土星明显大、冰巨次之；太阳艺术放大 ×1.5（函数比 7.9，实际约 11.9，UI 已标注）；太阳亮度对齐 Spaces 基准版色温并加强：HDR 光球、双层 Bloom、日冕/光晕扩围、横向光条、太阳风粒子、日珥弧
- 太阳：Worley 米粒对流胞元、临边昏暗 u=.47/v=.23、5778K 色调、色球、日冕散射衰减、
  PSF 式辉光（非假光环）；ACES 电影级色调映射
- 银河：棒旋形态（中央棒+核球+四旋臂密度波+尘埃带+HII 区+银晕），螺距视觉放宽防缠绕成环；
  银心人马座 A*（约 430 万 M☉，弱吸积、无喷流）；银河尺度下太阳系真实比例不可见，
  只以光点标记太阳（猎户支臂，距银心约 2.6 万光年）
- 时间：真实周期比例，流速实时至 4000 天/秒；银河模式为银河年口径

## 操作

拖拽旋转 · 滚轮连续缩放（太阳系⇄银河连续跨尺度过渡）· 点击天体聚焦 ·
V 自由飞行（WASD）· P 暂停 · 深链 `?body=earth` / `?mode=galaxy` / `?view=saturn`
