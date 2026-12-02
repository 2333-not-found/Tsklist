import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // 相对路径产物：dist 可以直接放到 nginx 任意目录（/、/tsklist/ 都行）
  base: './',
  plugins: [react()],
  server: {
    proxy: {
      // 本地开发时前端跑 5173，后端跑 3000
      '/api': { target: 'http://127.0.0.1:3000', changeOrigin: true },
    },
  },
  build: {
    target: 'es2020',
    sourcemap: false,
    rollupOptions: {
      // 产物入口叫 git.html：上传到 nginx 后 /git 就能打开
      input: 'git.html',
      output: {
        // 第三方依赖单独成块，便于 nginx 上做长缓存
        manualChunks: {
          react: ['react', 'react-dom'],
          mui: ['@mui/material', '@mui/icons-material', '@emotion/react', '@emotion/styled'],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.ts',
    css: false,
  },
});
