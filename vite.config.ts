// 中文注释：Vite 配置——入口为 test.html（测试版），相对路径部署到 GitHub Pages 任意子路径。
import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      input: { test: resolve(__dirname, 'test.html') },
    },
  },
});
