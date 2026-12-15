/* 中文注释：应用入口——装配 Three.js（npm 锁定版本）与遗留场景模块。
 * 遗留模块由旧单文件拆分而来，共享同一全局作用域（历史结构），
 * 因此以原始文本按序拼接后在全局作用域执行；新增功能请写独立模块。
 * 顺序不可调换：core → sun → planets → galaxy → post-ui → mode-loop → enhance */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import './styles/main.css';

import core from './legacy/core.ts?raw';
import sun from './legacy/sun.ts?raw';
import planets from './legacy/planets.ts?raw';
import galaxy from './legacy/galaxy.ts?raw';
import postUi from './legacy/post-ui.ts?raw';
import modeLoop from './legacy/mode-loop.ts?raw';
import enhance from './legacy/enhance.ts?raw';

// 中文注释：模块命名空间不可扩展，复制一份并挂 addons，兼容遗留代码的解构写法
(window as unknown as { THREE: unknown }).THREE = {
  ...THREE, OrbitControls, CSS2DRenderer, CSS2DObject, EffectComposer, RenderPass, UnrealBloomPass, OutputPass, ShaderPass,
};

const code = [core, sun, planets, galaxy, postUi, modeLoop, enhance].join('\n;\n');
// 中文注释：间接 eval 在全局作用域执行，保证跨模块共享声明
(0, eval)(code);
